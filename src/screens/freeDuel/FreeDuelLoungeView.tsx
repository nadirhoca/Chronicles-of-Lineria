import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  Clock,
  Copy,
  Heart,
  Layers,
  Link2,
  Mail,
  Radio,
  Sliders,
  Sparkles,
  Swords,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { Faction, StarRating } from '../../types/game';
import {
  cloneFreeDuelRules,
  computeFreeDuelHeroMaxHp,
  FREE_DUEL_ALL_FACTIONS,
  FREE_DUEL_ALL_STARS,
  FREE_DUEL_COST_OPTIONS,
  FREE_DUEL_LEVEL_OPTIONS,
  FREE_DUEL_PRESETS,
  FREE_DUEL_TURN_OPTIONS,
  getEligibleFreeDuelCards,
  getMinimumValidCostCap,
  validateFreeDuelRules,
  type FreeDuelAiStyle,
  type FreeDuelRules,
  type FreeDuelTurnSeconds,
} from '../../engine/freeDuel';
import {
  buildPvpInviteUrl,
  buildPvpMailtoUrl,
  copyTextToClipboard,
  extractPvpCodeFromUrl,
  type PvpRole,
} from '../../utils/pvpTransport';
import { FACTION_META } from '../../components/CardFace';
import { useGameStore } from '../../store/useGameStore';
import { playSfx } from '../../utils/sfx';
import { AI_STYLES, HERO_HP_MODES, rulesMatchPreset } from './freeDuelShared';

export interface FreeDuelLoungeViewProps {
  localName: string;
  onUpdateLocalName: (name: string) => void;
  rules: FreeDuelRules;
  duelTurnSeconds: FreeDuelTurnSeconds;
  onUpdateRules: (nextRules: FreeDuelRules, nextTurnSeconds: FreeDuelTurnSeconds) => void;
  aiStyle: FreeDuelAiStyle;
  onChangeAiStyle: (style: FreeDuelAiStyle) => void;
  deckCardIds: string[];
  roomCode: string | null;
  role: PvpRole | null;
  peerConnected: boolean;
  rivalName: string | null;
  hostReady: boolean;
  guestReady: boolean;
  errorMessage: string | null;
  onHostRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: () => void;
  onProceedSoloToBuild: () => void;
  onBackToMenu: () => void;
}

export function FreeDuelLoungeView({
  localName,
  onUpdateLocalName,
  rules,
  duelTurnSeconds,
  onUpdateRules,
  aiStyle,
  onChangeAiStyle,
  deckCardIds,
  roomCode,
  role,
  peerConnected,
  rivalName,
  hostReady,
  guestReady,
  errorMessage,
  onHostRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onProceedSoloToBuild,
  onBackToMenu,
}: FreeDuelLoungeViewProps) {
  const sfxEnabled = useGameStore((s) => s.sfxEnabled);

  const inRoom = Boolean(roomCode && role);
  const isHost = role === 'host';
  const isGuest = role === 'guest';
  const canEditRules = !inRoom || isHost;
  const myReady = isHost ? hostReady : guestReady;

  const [loungeTab, setLoungeTab] = useState<'ai' | 'friend'>('ai');
  const [joinInput, setJoinInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const rulesCheck = useMemo(() => validateFreeDuelRules(rules), [rules]);
  const costFloorInfo = useMemo(() => getMinimumValidCostCap(rules), [rules]);
  const heroMaxHp = useMemo(() => computeFreeDuelHeroMaxHp(rules), [rules]);
  const eligibleCards = useMemo(() => getEligibleFreeDuelCards(rules), [rules]);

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

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = extractPvpCodeFromUrl(joinInput);
    if (!code) {
      setJoinError('Enter a valid 6-character room code (e.g. A7K9P2) or paste an invite link.');
      return;
    }
    setJoinError(null);
    playSfx('click', sfxEnabled);
    onJoinRoom(code);
  };

  const patchRules = (patch: Partial<FreeDuelRules>, nextTurn?: FreeDuelTurnSeconds) => {
    if (!canEditRules) return;
    playSfx('click', sfxEnabled);
    const updated: FreeDuelRules = {
      ...cloneFreeDuelRules(rules),
      ...patch,
      duelTurnSeconds: nextTurn ?? rules.duelTurnSeconds ?? duelTurnSeconds,
    };
    onUpdateRules(updated, nextTurn ?? duelTurnSeconds);
  };

  const toggleAllowedStar = (star: StarRating) => {
    if (!canEditRules) return;
    const exists = rules.allowedStars.includes(star);
    const nextStars = exists
      ? rules.allowedStars.filter((s) => s !== star)
      : ([...rules.allowedStars, star].sort((a, b) => a - b) as StarRating[]);
    patchRules({ starMode: 'custom', allowedStars: nextStars });
  };

  const toggleAllowedFaction = (faction: Faction) => {
    if (!canEditRules) return;
    const exists = rules.allowedFactions.includes(faction);
    const nextFactions = exists
      ? rules.allowedFactions.filter((f) => f !== faction)
      : [...rules.allowedFactions, faction];
    patchRules({ allowedFactions: nextFactions });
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
            <Sliders className="w-4 h-4 text-emerald-400" />
            <span className="font-display font-bold text-slate-100 tracking-wide">
              Free Duel · Custom Rules
            </span>
          </div>

          <div className="text-xs text-slate-400 truncate max-w-[130px] sm:max-w-[200px]">
            Warden: <span className="text-slate-100 font-semibold">{localName}</span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-3 sm:px-6 py-5 sm:py-7 space-y-5">
        {errorMessage && (
          <div className="rounded-xl border border-rose-500/45 bg-rose-950/30 p-3.5 text-xs text-rose-200">
            {errorMessage}
          </div>
        )}

        {/* Top Panel: Play vs AI / Invite Friend Tabs OR Active P2P Wait Lounge */}
        {!inRoom ? (
          <section className="rounded-xl border border-slate-800 bg-[#111827] p-4 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-emerald-300">
                  All 100 Cards Unlocked · Custom Rules Skirmish
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-100">
                  Free Duel Arena
                </h1>
                <p className="text-xs sm:text-sm text-slate-400 max-w-2xl leading-relaxed">
                  Craft custom match rules, build freely from all 100 cards at uniform level, and
                  clash in the 3-Zone Manual Arena against AI or a friend over P2P.
                </p>
              </div>

              <div className="w-full sm:w-56 shrink-0">
                <label
                  htmlFor="freeduel-display-name"
                  className="block text-[11px] font-semibold text-slate-400 mb-1"
                >
                  Your Duel Name
                </label>
                <input
                  id="freeduel-display-name"
                  type="text"
                  maxLength={28}
                  value={localName}
                  onChange={(e) => onUpdateLocalName(e.target.value)}
                  placeholder="Warden of Lineria"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-emerald-400"
                />
              </div>
            </div>

            {/* Interactive Mode Tabs */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800 w-full sm:w-fit">
              <button
                type="button"
                onClick={() => {
                  playSfx('click', sfxEnabled);
                  setLoungeTab('ai');
                }}
                className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  loungeTab === 'ai'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <Bot className="w-4 h-4" />
                Play vs AI
              </button>
              <button
                type="button"
                onClick={() => {
                  playSfx('click', sfxEnabled);
                  setLoungeTab('friend');
                }}
                className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  loungeTab === 'friend'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <Users className="w-4 h-4" />
                Invite Friend (1v1 P2P)
              </button>
            </div>

            {loungeTab === 'ai' ? (
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-2 border-t border-slate-800/80">
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-300">AI Opponent Strategy</div>
                  <div className="grid grid-cols-3 gap-2">
                    {AI_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          playSfx('click', sfxEnabled);
                          onChangeAiStyle(st.id);
                        }}
                        className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                          aiStyle === st.id
                            ? 'border-emerald-400 bg-emerald-500/15 text-emerald-100'
                            : 'border-slate-800 bg-slate-950/75 text-slate-400 hover:text-slate-200 hover:border-slate-600'
                        }`}
                      >
                        <div className="text-xs font-bold">{st.label}</div>
                        <div className="text-[10px] opacity-80 hidden sm:block">{st.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!rulesCheck.valid}
                  onClick={() => {
                    playSfx('click', sfxEnabled);
                    onProceedSoloToBuild();
                  }}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-sm transition-colors whitespace-nowrap shrink-0"
                >
                  <Layers className="w-4 h-4" />
                  Build Deck &amp; Play vs AI
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
                {/* Host Free Duel Room */}
                <div className="rounded-xl border border-amber-500/35 bg-slate-950/60 p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-2 text-amber-300 font-display font-bold text-base">
                      <Radio className="w-4 h-4" />
                      Host Free Duel Room
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Generate a 6-character room code and invite link. You control the rules below
                      and launch the Deck Builder once both players click Ready ✓.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      playSfx('click', sfxEnabled);
                      onHostRoom();
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition-colors"
                  >
                    <Swords className="w-4 h-4" />
                    Create Free Duel Room
                  </button>
                </div>

                {/* Join Friend Room */}
                <form
                  onSubmit={handleJoinSubmit}
                  className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="inline-flex items-center gap-2 text-sky-300 font-display font-bold text-base">
                      <Link2 className="w-4 h-4" />
                      Join a Friend
                    </div>
                    <input
                      type="text"
                      value={joinInput}
                      onChange={(e) => {
                        setJoinInput(e.target.value);
                        if (joinError) setJoinError(null);
                      }}
                      placeholder="6-char code (A7K9P2) or invite link"
                      aria-label="Free Duel room code or invite link"
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm tracking-wider text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-sky-400"
                    />
                    {joinError && <p className="text-[11px] text-rose-400">{joinError}</p>}
                  </div>
                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm transition-colors"
                  >
                    <Users className="w-4 h-4" />
                    Join Room
                  </button>
                </form>
              </div>
            )}
          </section>
        ) : (
          /* ACTIVE P2P FREE DUEL WAIT LOUNGE */
          <div className="space-y-4">
            <section className="rounded-xl border border-amber-500/40 bg-[#111827] p-4 sm:p-5 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                    {peerConnected
                      ? 'Both Players Connected — Free Duel Wait Lounge'
                      : isHost
                      ? 'Waiting for Friend to Join'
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
                    href={buildPvpMailtoUrl(roomCode!, localName, 'free_duel')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-700 hover:border-slate-500 bg-slate-900 text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    <Mail className="w-3.5 h-3.5 text-amber-300" />
                    Email Invite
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
                    aria-label="Shareable Free Duel invite link"
                    onFocus={(e) => e.currentTarget.select()}
                    onClick={(e) => e.currentTarget.select()}
                    className="w-full bg-transparent font-mono text-[11px] text-slate-300 focus:outline-none truncate"
                  />
                </div>
              )}

              {deckCardIds.length > 0 && (
                <p className="text-xs text-slate-400 tabular-nums">
                  Preserved deck ready ({deckCardIds.length} cards) — carries into Deck Builder when both click Ready ✓.
                </p>
              )}
            </section>

            {/* Host & Guest Ready Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Host Slot */}
              <div
                className={`rounded-xl border p-4 sm:p-5 space-y-3 ${
                  hostReady
                    ? 'border-emerald-500/60 bg-emerald-950/15'
                    : 'border-slate-800 bg-[#111827]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    Host {isHost ? '(You · Rulemaker)' : '(Rulemaker)'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
                    <Wifi className="w-3.5 h-3.5" />
                    {isHost || peerConnected ? 'Connected' : 'Connecting...'}
                  </span>
                </div>
                {isHost ? (
                  <input
                    type="text"
                    maxLength={28}
                    value={localName}
                    onChange={(e) => onUpdateLocalName(e.target.value)}
                    aria-label="Host duel name"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-display text-base font-bold text-slate-100 focus:outline-none focus:border-amber-400"
                  />
                ) : (
                  <div className="font-display text-xl font-bold text-slate-100 truncate">
                    {rivalName || 'Connecting to Host...'}
                  </div>
                )}
                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between">
                  <span className={`text-xs font-semibold ${hostReady ? 'text-emerald-300' : 'text-slate-400'}`}>
                    {hostReady ? 'Ready ✓' : 'Not Ready'}
                  </span>
                  {isHost && (
                    <button
                      type="button"
                      disabled={!peerConnected || !rulesCheck.valid}
                      onClick={() => {
                        playSfx('click', sfxEnabled);
                        onToggleReady();
                      }}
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
                className={`rounded-xl border p-4 sm:p-5 space-y-3 ${
                  guestReady
                    ? 'border-emerald-500/60 bg-emerald-950/15'
                    : 'border-slate-800 bg-[#111827]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                    Guest {isGuest ? '(You)' : ''}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                      isGuest || peerConnected ? 'text-emerald-300' : 'text-slate-500'
                    }`}
                  >
                    {isGuest || peerConnected ? (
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
                {isGuest ? (
                  <input
                    type="text"
                    maxLength={28}
                    value={localName}
                    onChange={(e) => onUpdateLocalName(e.target.value)}
                    aria-label="Guest duel name"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-display text-base font-bold text-slate-100 focus:outline-none focus:border-sky-400"
                  />
                ) : (
                  <div className="font-display text-xl font-bold text-slate-100 truncate">
                    {peerConnected ? rivalName || 'Friend' : 'Open Seat...'}
                  </div>
                )}
                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between">
                  <span className={`text-xs font-semibold ${guestReady ? 'text-emerald-300' : 'text-slate-400'}`}>
                    {!peerConnected && isHost
                      ? 'Share invite link above'
                      : guestReady
                      ? 'Ready ✓'
                      : 'Not Ready'}
                  </span>
                  {isGuest && (
                    <button
                      type="button"
                      disabled={!peerConnected || !rulesCheck.valid}
                      onClick={() => {
                        playSfx('click', sfxEnabled);
                        onToggleReady();
                      }}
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
          </div>
        )}

        {/* RULEMAKER CONFIGURATION PANEL */}
        <section className="rounded-xl border border-slate-800 bg-[#111827] p-4 sm:p-6 space-y-5">
          {/* Header + Live Summary */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-100">
                Match Rulemaker
              </h2>
              <p className="text-xs text-slate-400">
                {inRoom
                  ? isHost
                    ? 'Editing any rule resets both Ready flags and syncs to your friend.'
                    : 'Rules are configured by the Host.'
                  : 'Pick a quick preset or customize every rule below.'}
              </p>
            </div>
            <div className="text-xs sm:text-sm font-mono tabular-nums text-slate-200 whitespace-nowrap">
              Eligible:{' '}
              <strong className={rulesCheck.valid ? 'text-emerald-300' : 'text-rose-400'}>
                {rulesCheck.eligibleCardCount} cards
              </strong>
              <span className="text-slate-600 mx-2" aria-hidden="true">·</span>
              Hero HP:{' '}
              <strong className="text-amber-300">{heroMaxHp.toLocaleString()}</strong>
            </div>
          </div>

          {/* Inline Impossible Rules Warning */}
          {!rulesCheck.valid && (
            <div className="rounded-lg border border-rose-500/50 bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{rulesCheck.reason}</span>
              </div>
              {canEditRules &&
                costFloorInfo &&
                rules.costCap !== null &&
                costFloorInfo.minCost > rules.costCap && (
                  <button
                    type="button"
                    onClick={() => patchRules({ costCap: costFloorInfo.suggestedCostCap })}
                    className="px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] whitespace-nowrap shrink-0 transition-colors"
                  >
                    Raise Cost Limit to{' '}
                    {costFloorInfo.suggestedCostCap === null
                      ? 'Unlimited'
                      : costFloorInfo.suggestedCostCap}
                  </button>
                )}
            </div>
          )}

          {/* 5 Quick Presets */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-300">Quick Presets</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              {FREE_DUEL_PRESETS.map((preset) => {
                const active = rulesMatchPreset(rules, preset.rules);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={!canEditRules}
                    onClick={() => {
                      playSfx('click', sfxEnabled);
                      onUpdateRules(
                        cloneFreeDuelRules({ ...preset.rules, duelTurnSeconds }),
                        duelTurnSeconds
                      );
                    }}
                    className={`rounded-lg border p-2.5 text-left transition-colors disabled:opacity-75 ${
                      active
                        ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                        : 'border-slate-800 bg-slate-950/75 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="text-xs font-bold leading-snug">{preset.name}</div>
                    <div className="mt-0.5 text-[10px] text-slate-400 leading-snug">
                      {preset.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Rule Controls Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {/* Cost Limit */}
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold text-slate-300">Cost Limit</div>
                {costFloorInfo && costFloorInfo.minCost > 30 && (
                  <span className="text-[11px] font-mono tabular-nums text-amber-300/90">
                    Min {costFloorInfo.minCost} for {rules.minCards} cards
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {FREE_DUEL_COST_OPTIONS.map((cap) => {
                  const active = rules.costCap === cap;
                  const tooLow =
                    cap !== null && costFloorInfo !== null && cap < costFloorInfo.minCost;
                  return (
                    <button
                      key={String(cap)}
                      type="button"
                      disabled={!canEditRules || (tooLow && !active)}
                      title={
                        tooLow && costFloorInfo
                          ? `Requires at least ${costFloorInfo.minCost} Cost for ${rules.minCards} cards`
                          : undefined
                      }
                      onClick={() => patchRules({ costCap: cap })}
                      className={`px-3 py-1.5 rounded-md font-mono font-semibold tabular-nums transition-colors whitespace-nowrap ${
                        active
                          ? tooLow
                            ? 'bg-rose-500/90 text-white ring-1 ring-rose-300'
                            : 'bg-amber-500 text-slate-950'
                          : tooLow
                          ? 'bg-slate-900/60 text-slate-600 line-through cursor-not-allowed'
                          : 'bg-slate-900 text-slate-300 hover:text-white disabled:opacity-65'
                      }`}
                    >
                      {cap === null ? 'Unlimited' : cap}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Card Level */}
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 space-y-2">
              <div className="font-semibold text-slate-300">Uniform Card Level</div>
              <div className="flex gap-1.5">
                {FREE_DUEL_LEVEL_OPTIONS.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    disabled={!canEditRules}
                    onClick={() => patchRules({ cardLevel: lvl })}
                    className={`flex-1 py-1.5 rounded-md font-mono font-semibold tabular-nums transition-colors whitespace-nowrap ${
                      rules.cardLevel === lvl
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-900 text-slate-300 hover:text-white disabled:opacity-65'
                    }`}
                  >
                    Lv {lvl}
                  </button>
                ))}
              </div>
            </div>

            {/* Star Mode & Custom Stars */}
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 space-y-2.5">
              <div className="font-semibold text-slate-300">Star Rules</div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={!canEditRules}
                  onClick={() =>
                    patchRules({ starMode: 'hierarchy', allowedStars: [...FREE_DUEL_ALL_STARS] })
                  }
                  className={`flex-1 py-1.5 px-2.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                    rules.starMode === 'hierarchy'
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:text-white disabled:opacity-65'
                  }`}
                >
                  Army Hierarchy
                </button>
                <button
                  type="button"
                  disabled={!canEditRules}
                  onClick={() =>
                    patchRules({
                      starMode: 'custom',
                      allowedStars:
                        rules.allowedStars.length > 0 ? rules.allowedStars : [...FREE_DUEL_ALL_STARS],
                    })
                  }
                  className={`flex-1 py-1.5 px-2.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                    rules.starMode === 'custom'
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:text-white disabled:opacity-65'
                  }`}
                >
                  Custom Stars
                </button>
              </div>
              {rules.starMode === 'hierarchy' ? (
                <p className="text-[11px] text-slate-400">
                  Max 1×5★, 2×4★, 3×3★; unlimited 1★ &amp; 2★ (within 3–10 cards &amp; Cost Cap).
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {FREE_DUEL_ALL_STARS.map((star) => {
                    const active = rules.allowedStars.includes(star);
                    return (
                      <button
                        key={star}
                        type="button"
                        disabled={!canEditRules}
                        onClick={() => toggleAllowedStar(star)}
                        className={`px-3 py-1.5 rounded-md font-mono font-bold transition-colors ${
                          active
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-900 text-slate-500 hover:text-slate-200 disabled:opacity-65'
                        }`}
                      >
                        {star}★
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Allowed Factions */}
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 space-y-2.5">
              <div className="font-semibold text-slate-300">Allowed Factions</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {FREE_DUEL_ALL_FACTIONS.map((faction) => {
                  const active = rules.allowedFactions.includes(faction);
                  return (
                    <button
                      key={faction}
                      type="button"
                      disabled={!canEditRules}
                      onClick={() => toggleAllowedFaction(faction)}
                      className={`py-1.5 px-2.5 rounded-md font-semibold border transition-colors whitespace-nowrap ${
                        active
                          ? `${FACTION_META[faction].border} ${FACTION_META[faction].surface} ${FACTION_META[faction].text}`
                          : 'border-slate-800 bg-slate-900 text-slate-500 hover:text-slate-300 disabled:opacity-65'
                      }`}
                    >
                      {FACTION_META[faction].label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Copy Limit & Mirror Match */}
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 space-y-2.5">
              <div className="font-semibold text-slate-300">Deck Copies &amp; Mirror Match</div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={!canEditRules}
                  onClick={() => patchRules({ singleton: true })}
                  className={`flex-1 py-1.5 px-2.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                    rules.singleton
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:text-white disabled:opacity-65'
                  }`}
                >
                  Singleton (1×)
                </button>
                <button
                  type="button"
                  disabled={!canEditRules}
                  onClick={() => patchRules({ singleton: false })}
                  className={`flex-1 py-1.5 px-2.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                    !rules.singleton
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:text-white disabled:opacity-65'
                  }`}
                >
                  Up to 2 Copies
                </button>
              </div>

              <button
                type="button"
                disabled={!canEditRules}
                onClick={() => patchRules({ mirrorMatch: !rules.mirrorMatch })}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-md border text-xs font-semibold transition-colors disabled:opacity-65 ${
                  rules.mirrorMatch
                    ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                    : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-sky-300" />
                  Mirror Match (Shared Host Deck)
                </span>
                <span className="font-mono">{rules.mirrorMatch ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            {/* Hero HP & Turn Timer */}
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-300 inline-flex items-center gap-1">
                  <Heart className="w-3.5 h-3.5 text-emerald-400" />
                  Hero HP Scaling
                </span>
                <span className="font-mono text-emerald-300 tabular-nums font-bold">
                  {heroMaxHp.toLocaleString()} HP
                </span>
              </div>
              <div className="flex gap-1.5">
                {HERO_HP_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!canEditRules}
                    onClick={() => patchRules({ heroHpMode: m.id })}
                    className={`flex-1 py-1.5 rounded-md font-semibold transition-colors whitespace-nowrap ${
                      rules.heroHpMode === m.id
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-900 text-slate-300 hover:text-white disabled:opacity-65'
                    }`}
                  >
                    {m.label} <span className="text-[10px] opacity-75">{m.sub}</span>
                  </button>
                ))}
              </div>

              <div className="pt-1 flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-300 inline-flex items-center gap-1 whitespace-nowrap">
                  <Clock className="w-3.5 h-3.5 text-rose-300" />
                  Turn Timer
                </span>
                <div className="flex gap-1.5">
                  {FREE_DUEL_TURN_OPTIONS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      disabled={!canEditRules}
                      onClick={() => patchRules({ duelTurnSeconds: sec }, sec)}
                      className={`px-3 py-1 rounded-md font-mono font-semibold tabular-nums transition-colors ${
                        duelTurnSeconds === sec
                          ? 'bg-rose-500 text-white'
                          : 'bg-slate-900 text-slate-300 hover:text-white disabled:opacity-65'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}