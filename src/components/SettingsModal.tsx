import { useState, useSyncExternalStore } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Music,
  RotateCcw,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { playSfx } from '../utils/sfx';
import { bgMusic } from '../utils/bgMusic';
import { copyBattleLog, downloadBattleLog } from '../utils/battleLogExport';

interface SettingsModalProps {
  onClose: () => void;
  onResetComplete: () => void;
}

export function SettingsModal({ onClose, onResetComplete }: SettingsModalProps) {
  const heroName = useGameStore((s) => s.hero.name);
  const sfxEnabled = useGameStore((s) => s.sfxEnabled);
  const sfxVolume = useGameStore((s) => s.sfxVolume);
  const musicEnabled = useGameStore((s) => s.musicEnabled);
  const musicVolume = useGameStore((s) => s.musicVolume);
  const lastBattleLog = useGameStore((s) => s.lastBattleLog);
  const setHeroName = useGameStore((s) => s.setHeroName);
  const setSfxEnabled = useGameStore((s) => s.setSfxEnabled);
  const setSfxVolume = useGameStore((s) => s.setSfxVolume);
  const setMusicEnabled = useGameStore((s) => s.setMusicEnabled);
  const setMusicVolume = useGameStore((s) => s.setMusicVolume);
  const resetSave = useGameStore((s) => s.resetSave);

  const musicState = useSyncExternalStore(bgMusic.subscribe, bgMusic.getSnapshot);

  const [nameInput, setNameInput] = useState(heroName);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [copiedLog, setCopiedLog] = useState(false);

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    if (nameInput.trim()) {
      setHeroName(nameInput);
      playSfx('click', sfxEnabled);
    }
  };

  const handleToggleSfx = () => {
    const next = !sfxEnabled;
    setSfxEnabled(next);
    if (next) {
      playSfx('click', true);
    }
  };

  const handleConfirmReset = () => {
    resetSave();
    setConfirmingReset(false);
    onResetComplete();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Game Settings"
    >
      <div
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl border border-slate-700 bg-[#101624] p-6 shadow-2xl space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <h2 className="font-display text-xl font-bold text-slate-100">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
            aria-label="Close settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hero Name */}
        <form onSubmit={handleSaveName} className="space-y-2">
          <label htmlFor="hero-name-input" className="block text-xs font-semibold text-slate-300">
            Hero Name
          </label>
          <div className="flex items-center gap-2">
            <input
              id="hero-name-input"
              type="text"
              maxLength={28}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-sm text-slate-100 focus:outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap"
            >
              Save
            </button>
          </div>
        </form>

        {/* Background Music Controls */}
        <div className="space-y-3 py-3 border-t border-slate-800">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-slate-100">Background Music</div>
              <div className="text-xs text-slate-400">
                Medieval soundtrack (random rotation during play).
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setMusicEnabled(!musicEnabled);
                playSfx('click', sfxEnabled);
              }}
              aria-pressed={musicEnabled}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                musicEnabled
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              {musicEnabled ? <Music className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              {musicEnabled ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex items-center gap-3">
            <label htmlFor="music-volume-slider" className="text-[11px] font-medium text-slate-400 w-14 shrink-0">
              Volume
            </label>
            <input
              id="music-volume-slider"
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(musicVolume * 100)}
              onChange={(e) => setMusicVolume(Number(e.target.value) / 100)}
              disabled={!musicEnabled}
              className="flex-1 accent-amber-400 cursor-pointer disabled:opacity-40"
            />
            <span className="text-[11px] text-slate-300 tabular-nums w-9 text-right shrink-0">
              {Math.round(musicVolume * 100)}%
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-400 truncate">
              {musicState.currentTrack
                ? `Now playing: ${musicState.currentTrack.label} (${musicState.currentTrack.id})`
                : 'Ready to play medieval tracks'}
            </span>
            <button
              type="button"
              disabled={!musicEnabled}
              onClick={() => {
                bgMusic.skipTrack();
                playSfx('click', sfxEnabled);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-700 hover:border-slate-500 bg-slate-900 text-[11px] font-semibold text-slate-200 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <SkipForward className="w-3.5 h-3.5" />
              Next Track
            </button>
          </div>
        </div>

        {/* Web Audio SFX Controls */}
        <div className="space-y-3 py-3 border-y border-slate-800">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-slate-100">Sound Effects</div>
              <div className="text-xs text-slate-400">
                Synthesized battle hits, card flips, and forge chimes.
              </div>
            </div>
            <button
              type="button"
              onClick={handleToggleSfx}
              aria-pressed={sfxEnabled}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                sfxEnabled
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              {sfxEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              {sfxEnabled ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex items-center gap-3">
            <label htmlFor="sfx-volume-slider" className="text-[11px] font-medium text-slate-400 w-14 shrink-0">
              Volume
            </label>
            <input
              id="sfx-volume-slider"
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(sfxVolume * 100)}
              onChange={(e) => setSfxVolume(Number(e.target.value) / 100)}
              disabled={!sfxEnabled}
              className="flex-1 accent-amber-400 cursor-pointer disabled:opacity-40"
            />
            <span className="text-[11px] text-slate-300 tabular-nums w-9 text-right shrink-0">
              {Math.round(sfxVolume * 100)}%
            </span>
          </div>
        </div>

        {/* Last Battle Log Export */}
        <div className="space-y-2.5 pb-4 border-b border-slate-800">
          <div>
            <div className="text-sm font-semibold text-slate-100">Last Battle Log</div>
            {lastBattleLog ? (
              <div className="text-xs text-slate-400 tabular-nums">
                Stage {lastBattleLog.stage}: {lastBattleLog.stageName} ·{' '}
                {lastBattleLog.winner === 'player'
                  ? 'Victory'
                  : lastBattleLog.winner === 'enemy'
                  ? 'Defeat'
                  : 'In Progress'}{' '}
                · {lastBattleLog.totalTurns} turns · {lastBattleLog.log.length} entries
              </div>
            ) : (
              <div className="text-xs text-slate-400">
                No battle recorded yet. Start any battle to automatically save its full log.
              </div>
            )}
          </div>

          {lastBattleLog && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyBattleLog(lastBattleLog, 'txt');
                  if (ok) {
                    setCopiedLog(true);
                    window.setTimeout(() => setCopiedLog(false), 1800);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 hover:border-slate-500 bg-slate-900 text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap"
              >
                {copiedLog ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedLog ? 'Copied' : 'Copy Log'}
              </button>
              <button
                type="button"
                onClick={() => downloadBattleLog(lastBattleLog, 'json')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 hover:border-slate-500 bg-slate-900 text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download JSON
              </button>
              <button
                type="button"
                onClick={() => downloadBattleLog(lastBattleLog, 'txt')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 hover:border-slate-500 bg-slate-900 text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download TXT
              </button>
            </div>
          )}
        </div>

        {/* Reset Save Data with Confirmation Prompt */}
        <div className="space-y-3">
          <div>
            <div className="text-sm font-semibold text-slate-100">Save Data</div>
            <div className="text-xs text-slate-400">
              Progress is stored locally in your browser. Resetting restores Hero Lv 1, 600 Gold,
              and the 6 starter cards.
            </div>
          </div>

          {!confirmingReset ? (
            <button
              type="button"
              onClick={() => setConfirmingReset(true)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-rose-500/40 bg-rose-950/25 hover:bg-rose-950/50 text-rose-300 text-xs font-semibold transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Reset Save Data
            </button>
          ) : (
            <div className="rounded-lg border border-rose-500/50 bg-rose-950/35 p-3.5 space-y-3">
              <div className="flex items-start gap-2 text-xs text-rose-200">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>
                  Are you sure you want to permanently erase your Hero level, Gold, collection, and
                  campaign progress?
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleConfirmReset}
                  className="flex-1 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingReset(false)}
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-semibold transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
