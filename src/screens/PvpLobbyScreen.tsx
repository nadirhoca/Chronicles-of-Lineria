import { useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Check,
  Clock,
  Coins,
  Copy,
  Link2,
  Mail,
  Radio,
  Shield,
  Sliders,
  Swords,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  buildPvpInviteUrl,
  buildPvpMailtoUrl,
  copyTextToClipboard,
  extractPvpCodeFromUrl,
  PVP_STARTING_GOLD_OPTIONS,
  PVP_TOKEN_OPTIONS,
  type PvpLobbyConfig,
  type PvpRole,
} from '../utils/pvpTransport';

interface PvpLobbyScreenProps {
  localName: string;
  onUpdateLocalName: (name: string) => void;
  roomCode: string | null;
  role: PvpRole | null;
  peerConnected: boolean;
  rivalName: string | null;
  config: PvpLobbyConfig;
  hostReady: boolean;
  guestReady: boolean;
  countdownValue: number | 'GO' | null;
  errorMessage: string | null;
  onHostRoom: () => void;
  onJoinRoom: (code: string) => void;
  onStartAiPractice: (config: PvpLobbyConfig) => void;
  onUpdateConfig: (next: PvpLobbyConfig) => void;
  onToggleReady: () => void;
  onLeaveRoom: () => void;
  onBackToMenu: () => void;
}

const PREP_OPTIONS = [
  { label: '3:00', value: 180 },
  { label: '5:00', value: 300 },
  { label: '7:00', value: 420 },
];

const LOCKIN_OPTIONS = [
  { label: '0:45', value: 45 },
  { label: '1:00', value: 60 },
  { label: '1:30', value: 90 },
];
const TURN_OPTIONS = [20, 30, 45];

export function PvpLobbyScreen({
  localName,
  onUpdateLocalName,
  roomCode,
  role,
  peerConnected,
  rivalName,
  config,
  hostReady,
  guestReady,
  countdownValue,
  errorMessage,
  onHostRoom,
  onJoinRoom,
  onStartAiPractice,
  onUpdateConfig,
  onToggleReady,
  onLeaveRoom,
  onBackToMenu,
}: PvpLobbyScreenProps) {
  const [joinInput, setJoinInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const inRoom = Boolean(roomCode && role);
  const isHost = role === 'host';
  const myReady = isHost ? hostReady : guestReady;

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = extractPvpCodeFromUrl(joinInput);
    if (!code) {
      setJoinError('Enter a valid 6-character room code (e.g. A7K9P2) or paste an invite link.');
      return;
    }
    setJoinError(null);
    onJoinRoom(code);
  };

  const inviteUrl = roomCode ? buildPvpInviteUrl(roomCode) : '';

  const handleCopyLink = async () => {
    if (!inviteUrl) return;
    const ok = await copyTextToClipboard(inviteUrl);
    if (ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  const handleCopyCode = async () => {
    if (!roomCode) return;
    const ok = await copyTextToClipboard(roomCode);
    if (ok) {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0f1c] text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-slate-800/90 bg-[#0d1424]/95 px-4 sm:px-6 py-3.5">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={inRoom ? onLeaveRoom : onBackToMenu}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300 hover:text-amber-300 transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            {inRoom ? 'Leave Room' : 'Main Menu'}
          </button>

          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Swords className="w-4 h-4 text-amber-400" />
            <span className="font-display font-bold text-slate-100 tracking-wide">
              Friend Duel · P2P Blitz
            </span>
          </div>

          <div className="text-xs text-slate-400 truncate max-w-[140px] sm:max-w-[200px]">
            Warden: <span className="text-slate-100 font-semibold">{localName}</span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {errorMessage && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3.5 text-xs text-rose-200">
            {errorMessage}
          </div>
        )}

        {!inRoom ? (
          <>
            {/* Intro + Display Name */}
            <section className="rounded-xl border border-slate-800 bg-[#111827] p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                    Serverless 1v1 Blitz · Zero Accounts
                  </div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-100">
                    Challenge a Friend Directly
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-400 max-w-2xl leading-relaxed">
                    Both players start fresh at Hero Lv 1 with Host-selected Starting Gold and
                    Campaign Battle Tokens. Build a War Deck during Blitz Prep, lock in tactical
                    powerups, then clash in a manual 3-Zone Arena Duel. Your Solo Campaign save is
                    never touched.
                  </p>
                </div>

                <div className="w-full sm:w-60 shrink-0">
                  <label
                    htmlFor="pvp-display-name"
                    className="block text-[11px] font-semibold text-slate-400 mb-1"
                  >
                    Your Duel Name
                  </label>
                  <input
                    id="pvp-display-name"
                    type="text"
                    maxLength={28}
                    value={localName}
                    onChange={(e) => onUpdateLocalName(e.target.value)}
                    placeholder="Warden of Lineria"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>
            </section>

            {/* 3 Entry Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Host Room */}
              <div className="rounded-xl border border-amber-500/40 bg-[#111827] p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-300">
                    <Radio className="w-5 h-5" />
                  </div>
                  <h2 className="font-display text-xl font-bold text-slate-100">Host Duel Room</h2>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Create a private 6-character room code (<span className="font-mono text-amber-200">A7K9P2</span>),
                    copy an instant invite link or email invite, and customize timers before launch.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onHostRoom}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition-colors"
                >
                  <Swords className="w-4 h-4" />
                  Create Room
                </button>
              </div>

              {/* Join Room */}
              <form
                onSubmit={handleJoinSubmit}
                className="rounded-xl border border-slate-800 bg-[#111827] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="w-10 h-10 rounded-lg bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-sky-300">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-100">Join a Friend</h2>
                    <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                      Enter the 6-character room code your friend shared (or open their invite link directly).
                    </p>
                  </div>
                  <div>
                    <input
                      type="text"
                      value={joinInput}
                      onChange={(e) => {
                        setJoinInput(e.target.value);
                        if (joinError) setJoinError(null);
                      }}
                      placeholder="A7K9P2 or invite link"
                      aria-label="Room Code or Invite Link"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm tracking-wider text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400"
                    />
                    {joinError && <p className="mt-1 text-[11px] text-rose-400">{joinError}</p>}
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm transition-colors"
                >
                  <Link2 className="w-4 h-4" />
                  Join Room
                </button>
              </form>

              {/* Solo Practice vs AI Blitz */}
              <div className="rounded-xl border border-emerald-500/35 bg-[#111827] p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="w-10 h-10 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-300">
                    <Bot className="w-5 h-5" />
                  </div>
                  <h2 className="font-display text-xl font-bold text-slate-100">
                    Solo Practice vs. AI
                  </h2>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Rehearse the entire 3-stage Blitz Prep, War Council Powerups, and 3-Zone Manual
                    Arena Duel solo against Iron Vanguard AI.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onStartAiPractice(config)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-emerald-500/60 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 font-bold text-sm transition-colors"
                >
                  <Bot className="w-4 h-4" />
                  Start AI Blitz
                </button>
              </div>
            </div>

            {/* Host / AI Practice Match Rules Setup at Entrance */}
            <section className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-amber-400" />
                  <h2 className="font-display text-lg font-bold text-slate-100">
                    Host Match Setup
                  </h2>
                </div>
                <span className="text-[11px] text-slate-400">
                  Applies when creating a room or starting AI Blitz
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                {/* Campaign Tokens Dropdown */}
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                  <label
                    htmlFor="entrance-tokens-select"
                    className="flex items-center gap-1.5 text-slate-300 font-semibold"
                  >
                    <Shield className="w-3.5 h-3.5 text-sky-300" />
                    Campaign Tokens
                  </label>
                  <select
                    id="entrance-tokens-select"
                    value={config.campaignTokens}
                    onChange={(e) =>
                      onUpdateConfig({ ...config, campaignTokens: Number(e.target.value) })
                    }
                    className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono font-semibold text-sky-200 focus:outline-none focus:border-sky-400"
                  >
                    {PVP_TOKEN_OPTIONS.map((tok) => (
                      <option key={tok} value={tok}>
                        {tok === 100 ? '100 (Time Limit Only)' : `${tok} Tokens`}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Starting Gold Dropdown */}
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                  <label
                    htmlFor="entrance-gold-select"
                    className="flex items-center gap-1.5 text-slate-300 font-semibold"
                  >
                    <Coins className="w-3.5 h-3.5 text-amber-300" />
                    Starting Gold
                  </label>
                  <select
                    id="entrance-gold-select"
                    value={config.startingGold}
                    onChange={(e) =>
                      onUpdateConfig({ ...config, startingGold: Number(e.target.value) })
                    }
                    className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono font-semibold text-amber-200 focus:outline-none focus:border-amber-400"
                  >
                    {PVP_STARTING_GOLD_OPTIONS.map((gold) => (
                      <option key={gold} value={gold}>
                        {gold.toLocaleString()} Gold
                      </option>
                    ))}
                  </select>
                </div>

                {/* Prep Timer */}
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-slate-400 font-semibold">
                    <Clock className="w-3.5 h-3.5 text-amber-300" />
                    Stage 1 Prep
                  </div>
                  <div className="flex gap-1.5">
                    {PREP_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onUpdateConfig({ ...config, prepSeconds: opt.value })}
                        className={`flex-1 py-1.5 rounded-md font-mono font-semibold tabular-nums transition-colors ${
                          config.prepSeconds === opt.value
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Lock-In Timer */}
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-slate-400 font-semibold">
                    <Clock className="w-3.5 h-3.5 text-emerald-300" />
                    Stage 2 Lock-In
                  </div>
                  <div className="flex gap-1.5">
                    {LOCKIN_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onUpdateConfig({ ...config, lockInSeconds: opt.value })}
                        className={`flex-1 py-1.5 rounded-md font-mono font-semibold tabular-nums transition-colors ${
                          config.lockInSeconds === opt.value
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Duel Turn Timer */}
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-slate-400 font-semibold">
                    <Swords className="w-3.5 h-3.5 text-rose-300" />
                    Stage 3 Turn
                  </div>
                  <div className="flex gap-1.5">
                    {TURN_OPTIONS.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => onUpdateConfig({ ...config, duelTurnSeconds: sec })}
                        className={`flex-1 py-1.5 rounded-md font-mono font-semibold tabular-nums transition-colors ${
                          config.duelTurnSeconds === sec
                            ? 'bg-rose-500 text-white'
                            : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          </>
        ) : (
          /* WAIT LOUNGE (WAITING_FOR_FRIEND -> WAIT_LOUNGE) */
          <div className="space-y-5">
            {/* Room Code & Share Bar */}
            <section className="rounded-xl border border-amber-500/40 bg-[#111827] p-5 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                    {peerConnected
                      ? 'Both Players Connected — Wait Lounge'
                      : isHost
                      ? 'Waiting for Friend — Match Timer Paused'
                      : 'Connecting to Host Room...'}
                  </div>
                  <div className="mt-1 flex items-center gap-3">
                    <h1 className="font-mono text-2xl sm:text-3xl font-bold tracking-wider text-slate-100">
                      {roomCode}
                    </h1>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-700 hover:border-amber-400 text-[11px] text-slate-300 hover:text-amber-200 transition-colors whitespace-nowrap"
                    >
                      {copiedCode ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedCode ? 'Copied' : 'Copy Code'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                    {copiedLink ? 'Invite Link Copied!' : 'Copy Invite Link'}
                  </button>
                  <a
                    href={buildPvpMailtoUrl(roomCode!, localName)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-700 hover:border-slate-500 bg-slate-900 text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    <Mail className="w-3.5 h-3.5 text-amber-300" />
                    Invite via Email
                  </a>
                </div>
              </div>

              {inviteUrl && (
                <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/75 px-3 py-2">
                  <Link2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <input
                    type="text"
                    readOnly
                    value={inviteUrl}
                    aria-label="Shareable invite link"
                    onFocus={(e) => e.currentTarget.select()}
                    onClick={(e) => e.currentTarget.select()}
                    className="w-full bg-transparent font-mono text-[11px] text-slate-300 focus:outline-none truncate"
                  />
                </div>
              )}

              <p className="text-xs text-slate-400">
                No countdown starts until both Host and Guest are connected and click{' '}
                <strong className="text-slate-200">Ready ✓</strong>.
              </p>
            </section>

            {/* Side-by-Side Roster + Ready Controls */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Host Slot */}
              <div
                className={`rounded-xl border p-5 space-y-3 ${
                  hostReady
                    ? 'border-emerald-500/60 bg-emerald-950/15'
                    : 'border-slate-800 bg-[#111827]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    Host {isHost ? '(You)' : ''}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
                    <Wifi className="w-3.5 h-3.5" />
                    {isHost || peerConnected ? 'Connected' : 'Connecting...'}
                  </span>
                </div>
                {isHost ? (
                  <div className="space-y-1">
                    <label
                      htmlFor="lounge-host-name"
                      className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400"
                    >
                      Your Duel Name (P2P Only)
                    </label>
                    <input
                      id="lounge-host-name"
                      type="text"
                      maxLength={28}
                      disabled={countdownValue !== null}
                      value={localName}
                      onChange={(e) => onUpdateLocalName(e.target.value)}
                      placeholder="Warden of Lineria"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-display text-base font-bold text-slate-100 focus:outline-none focus:border-amber-400 disabled:opacity-60"
                    />
                  </div>
                ) : (
                  <div className="font-display text-xl font-bold text-slate-100 truncate">
                    {rivalName || 'Connecting to Host...'}
                  </div>
                )}
                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between">
                  <span
                    className={`text-xs font-semibold ${
                      hostReady ? 'text-emerald-300' : 'text-slate-400'
                    }`}
                  >
                    {hostReady ? 'Ready ✓' : 'Not Ready'}
                  </span>
                  {isHost && (
                    <button
                      type="button"
                      disabled={!peerConnected}
                      onClick={onToggleReady}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                        myReady
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                          : 'bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      {myReady ? 'Ready ✓' : 'Click Ready'}
                    </button>
                  )}
                </div>
              </div>

              {/* Guest Slot */}
              <div
                className={`rounded-xl border p-5 space-y-3 ${
                  guestReady
                    ? 'border-emerald-500/60 bg-emerald-950/15'
                    : 'border-slate-800 bg-[#111827]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                    Guest {!isHost ? '(You)' : ''}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                      !isHost || peerConnected ? 'text-emerald-300' : 'text-slate-500'
                    }`}
                  >
                    {!isHost || peerConnected ? (
                      <>
                        <Wifi className="w-3.5 h-3.5" />
                        Connected
                      </>
                    ) : (
                      <>
                        <WifiOff className="w-3.5 h-3.5" />
                        Waiting for Friend
                      </>
                    )}
                  </span>
                </div>
                {!isHost ? (
                  <div className="space-y-1">
                    <label
                      htmlFor="lounge-guest-name"
                      className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400"
                    >
                      Your Duel Name (P2P Only)
                    </label>
                    <input
                      id="lounge-guest-name"
                      type="text"
                      maxLength={28}
                      disabled={countdownValue !== null}
                      value={localName}
                      onChange={(e) => onUpdateLocalName(e.target.value)}
                      placeholder="Warden of Lineria"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-display text-base font-bold text-slate-100 focus:outline-none focus:border-sky-400 disabled:opacity-60"
                    />
                  </div>
                ) : (
                  <div className="font-display text-xl font-bold text-slate-100 truncate">
                    {peerConnected ? rivalName || 'Friend' : 'Open Seat...'}
                  </div>
                )}
                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between">
                  <span
                    className={`text-xs font-semibold ${
                      guestReady ? 'text-emerald-300' : 'text-slate-400'
                    }`}
                  >
                    {!peerConnected && isHost
                      ? 'Share invite link above'
                      : guestReady
                      ? 'Ready ✓'
                      : 'Not Ready'}
                  </span>
                  {!isHost && (
                    <button
                      type="button"
                      disabled={!peerConnected}
                      onClick={onToggleReady}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                        myReady
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                          : 'bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      {myReady ? 'Ready ✓' : 'Click Ready'}
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Match Rules Configuration */}
            <section className="rounded-xl border border-slate-800 bg-[#111827] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-amber-400" />
                  <h2 className="font-display text-lg font-bold text-slate-100">Match Rules</h2>
                </div>
                <span className="text-[11px] text-slate-400">
                  {isHost
                    ? 'Editing any setting resets both Ready flags automatically'
                    : 'Configured by Host'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                {/* Campaign Tokens Dropdown */}
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                  <label
                    htmlFor="lounge-tokens-select"
                    className="flex items-center gap-1.5 text-slate-300 font-semibold"
                  >
                    <Shield className="w-3.5 h-3.5 text-sky-300" />
                    Campaign Tokens
                  </label>
                  <select
                    id="lounge-tokens-select"
                    disabled={!isHost}
                    value={config.campaignTokens}
                    onChange={(e) =>
                      onUpdateConfig({ ...config, campaignTokens: Number(e.target.value) })
                    }
                    className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono font-semibold text-sky-200 disabled:opacity-70 focus:outline-none focus:border-sky-400"
                  >
                    {PVP_TOKEN_OPTIONS.map((tok) => (
                      <option key={tok} value={tok}>
                        {tok === 100 ? '100 (Time Limit Only)' : `${tok} Tokens`}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Starting Gold Dropdown */}
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                  <label
                    htmlFor="lounge-gold-select"
                    className="flex items-center gap-1.5 text-slate-300 font-semibold"
                  >
                    <Coins className="w-3.5 h-3.5 text-amber-300" />
                    Starting Gold
                  </label>
                  <select
                    id="lounge-gold-select"
                    disabled={!isHost}
                    value={config.startingGold}
                    onChange={(e) =>
                      onUpdateConfig({ ...config, startingGold: Number(e.target.value) })
                    }
                    className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono font-semibold text-amber-200 disabled:opacity-70 focus:outline-none focus:border-amber-400"
                  >
                    {PVP_STARTING_GOLD_OPTIONS.map((gold) => (
                      <option key={gold} value={gold}>
                        {gold.toLocaleString()} Gold
                      </option>
                    ))}
                  </select>
                </div>

                {/* Prep Timer */}
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-slate-400 font-semibold">
                    <Clock className="w-3.5 h-3.5 text-amber-300" />
                    Stage 1 Prep
                  </div>
                  <div className="flex gap-1.5">
                    {PREP_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateConfig({ ...config, prepSeconds: opt.value })}
                        className={`flex-1 py-1.5 rounded-md font-mono font-semibold tabular-nums transition-colors ${
                          config.prepSeconds === opt.value
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-900 text-slate-400 hover:text-slate-200 disabled:hover:text-slate-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Lock-In Timer */}
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-slate-400 font-semibold">
                    <Clock className="w-3.5 h-3.5 text-emerald-300" />
                    Stage 2 Lock-In
                  </div>
                  <div className="flex gap-1.5">
                    {LOCKIN_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateConfig({ ...config, lockInSeconds: opt.value })}
                        className={`flex-1 py-1.5 rounded-md font-mono font-semibold tabular-nums transition-colors ${
                          config.lockInSeconds === opt.value
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-slate-900 text-slate-400 hover:text-slate-200 disabled:hover:text-slate-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Duel Turn Timer */}
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-slate-400 font-semibold">
                    <Swords className="w-3.5 h-3.5 text-rose-300" />
                    Stage 3 Turn
                  </div>
                  <div className="flex gap-1.5">
                    {TURN_OPTIONS.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateConfig({ ...config, duelTurnSeconds: sec })}
                        className={`flex-1 py-1.5 rounded-md font-mono font-semibold tabular-nums transition-colors ${
                          config.duelTurnSeconds === sec
                            ? 'bg-rose-500 text-white'
                            : 'bg-slate-900 text-slate-400 hover:text-slate-200 disabled:hover:text-slate-400'
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Synced 3 -> 2 -> 1 -> GO! Launch Overlay */}
      {countdownValue !== null && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/90 backdrop-blur-md p-6 text-center"
          role="dialog"
          aria-modal="true"
          aria-label="Match starting countdown"
        >
          <div className="text-xs font-bold uppercase tracking-[0.25em] text-amber-300 mb-3">
            Blitz Prep Launching
          </div>
          <div className="font-display text-7xl sm:text-8xl font-extrabold text-amber-400 drop-shadow-[0_0_24px_rgba(245,158,11,0.55)] tabular-nums">
            {countdownValue}
          </div>
          <p className="mt-4 text-sm text-slate-300">
            {config.startingGold.toLocaleString()} Gold ·{' '}
            {config.campaignTokens === 100
              ? '100 Tokens (Time Limit)'
              : `${config.campaignTokens} Campaign Battle Tokens`}{' '}
            · Build your War Deck!
          </p>
        </div>
      )}
    </div>
  );
}
