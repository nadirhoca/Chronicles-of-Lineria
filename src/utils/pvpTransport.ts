import { joinRoom } from 'trystero';
import pkg from '../../package.json';
import type { FreeDuelRules } from '../engine/freeDuel';
import type { PvpPlayerConfig, PvpTurnAction } from '../engine/pvpEngine';

const APP_ID = 'chronicles-of-lineria-pvp-v1';

export const PVP_GAME_VERSION: string = pkg.version;
export const PVP_ROOM_CODE_LENGTH = 6;
export const PVP_PUBLISHED_APP_URL = 'https://chronicles-of-lineria.ai.studio';
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const PVP_TOKEN_OPTIONS = [10, 20, 30, 40, 50, 100] as const;
export const PVP_STARTING_GOLD_OPTIONS = [0, 1000, 2000, 3000, 4000, 5000] as const;

export interface PvpLobbyConfig {
  prepSeconds: number;
  campaignTokens: number;
  startingGold: number;
  lockInSeconds: number;
  duelTurnSeconds: number;
}

export const DEFAULT_PVP_LOBBY_CONFIG: PvpLobbyConfig = {
  prepSeconds: 300,
  campaignTokens: 20,
  startingGold: 1000,
  lockInSeconds: 60,
  duelTurnSeconds: 30,
};

export type PvpRole = 'host' | 'guest';
export type PvpRoomMode = 'blitz' | 'free_duel';

export type PvpMessage =
  | { type: 'JOIN'; name: string; role: PvpRole; gameVersion: string; roomMode?: PvpRoomMode }
  | { type: 'NAME_UPDATE'; role: PvpRole; name: string }
  | { type: 'VERSION_MISMATCH'; gameVersion: string }
  | { type: 'LOBBY_CONFIG'; config: PvpLobbyConfig }
  | { type: 'FREE_DUEL_CONFIG'; rules: FreeDuelRules; duelTurnSeconds: number }
  | { type: 'READY_TOGGLE'; role: PvpRole; ready: boolean }
  | {
      type: 'START_BLITZ';
      gameVersion: string;
      prepSeconds: number;
      campaignTokens: number;
      startingGold: number;
      lockInSeconds: number;
      duelTurnSeconds: number;
      matchSeed: number;
    }
  | {
      type: 'START_FREE_DUEL_BUILD';
      rules: FreeDuelRules;
      duelTurnSeconds: number;
      matchSeed: number;
    }
  | { type: 'FREE_DUEL_LOCK'; role: PvpRole; cardIds: string[] }
  | { type: 'HEARTBEAT'; phase: 'prep' | 'lockin'; remainingSeconds: number }
  | { type: 'PREP_STATUS'; role: PvpRole; heroLevel: number; readyEarly: boolean }
  | { type: 'LEGENDARY_PULL'; role: PvpRole; name: string }
  | { type: 'START_LOCKIN'; lockInSeconds: number }
  | { type: 'LOCK_IN'; role: PvpRole; loadout: PvpPlayerConfig }
  | { type: 'LOADOUT_REJECTED'; reason: string }
  | { type: 'TURN_ACTION'; seq: number; turn: number; action: PvpTurnAction; stateHash: string }
  | { type: 'TURN_ACK'; seq: number; stateHash: string }
  | { type: 'PING'; seq: number }
  | { type: 'PONG'; seq: number }
  | { type: 'REMATCH'; role: PvpRole; wantsRematch: boolean };

export interface VersionCheckResult {
  compatible: boolean;
  reason?: string;
}

/**
 * Rejects Friend PvP matches between different game versions (or missing version headers).
 */
export function checkPvpVersionCompatibility(
  localVersion: string,
  remoteVersion: unknown
): VersionCheckResult {
  if (typeof remoteVersion !== 'string' || remoteVersion.trim().length === 0) {
    return {
      compatible: false,
      reason: `Game version mismatch: rival is running an incompatible/unknown version (expected v${localVersion}).`,
    };
  }
  const cleanRemote = remoteVersion.trim();
  if (cleanRemote !== localVersion) {
    return {
      compatible: false,
      reason: `Game version mismatch: you are on v${localVersion}, rival is on v${cleanRemote}. Both players must use the same version.`,
    };
  }
  return { compatible: true };
}

/**
 * Generates a 6-character uppercase room code using an unambiguous alphanumeric alphabet.
 */
export function generateRoomCode(): string {
  const bytes = new Uint8Array(PVP_ROOM_CODE_LENGTH);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < PVP_ROOM_CODE_LENGTH; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let code = '';
  for (let i = 0; i < PVP_ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

/**
 * Normalizes user-entered room codes by stripping whitespace/hyphens and uppercasing.
 */
export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Validates that a normalized room code is exactly 6 alphanumeric characters.
 */
export function isValidRoomCode(code: string): boolean {
  return /^[A-Z0-9]{6}$/.test(code);
}

function findPvpParamInString(segment: string): string | null {
  if (!segment) return null;
  const cleaned = segment.replace(/^[#?]+/, '');
  const queryPart = cleaned.includes('?') ? cleaned.slice(cleaned.indexOf('?') + 1) : cleaned;
  const params = new URLSearchParams(queryPart);
  for (const [key, value] of params.entries()) {
    if (key.toLowerCase() === 'pvp' && value) {
      const norm = normalizeRoomCode(value);
      if (isValidRoomCode(norm)) return norm;
    }
  }
  const match = cleaned.match(/(?:^|[&/?#])pvp=([A-Za-z0-9-]{6,10})/i);
  if (match) {
    const norm = normalizeRoomCode(match[1]);
    if (isValidRoomCode(norm)) return norm;
  }
  return null;
}

/**
 * Extracts a valid 6-character room code from a full URL, query string, hash fragment,
 * or raw room code input.
 */
export function extractPvpCodeFromUrl(urlOrInput: string): string | null {
  const trimmed = urlOrInput.trim();
  if (!trimmed) return null;

  // Try parsing as full URL first (supports both ?pvp=CODE and #pvp=CODE)
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const fromSearch = findPvpParamInString(parsed.search);
      if (fromSearch) return fromSearch;
      const fromHash = findPvpParamInString(parsed.hash);
      if (fromHash) return fromHash;
    } catch {
      // Fall through to regex extraction
    }
  }

  // Try query/hash parameter extraction on relative strings (?pvp=CODE or #pvp=CODE)
  if (trimmed.includes('=') || trimmed.includes('?') || trimmed.includes('#')) {
    const hashIdx = trimmed.indexOf('#');
    const searchPart = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
    const hashPart = hashIdx >= 0 ? trimmed.slice(hashIdx + 1) : '';
    const fromSearch = findPvpParamInString(searchPart);
    if (fromSearch) return fromSearch;
    const fromHash = findPvpParamInString(hashPart);
    if (fromHash) return fromHash;
  }

  const direct = normalizeRoomCode(trimmed);
  return isValidRoomCode(direct) ? direct : null;
}

export function getPvpCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return (
      findPvpParamInString(window.location.search) ??
      findPvpParamInString(window.location.hash) ??
      extractPvpCodeFromUrl(window.location.href)
    );
  } catch {
    return null;
  }
}

export function clearPvpCodeFromUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    let changed = false;
    if (url.searchParams.has('pvp')) {
      url.searchParams.delete('pvp');
      changed = true;
    }
    if (url.hash && /pvp=/i.test(url.hash)) {
      url.hash = '';
      changed = true;
    }
    if (changed) {
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  } catch {
    // Ignore history API errors in sandboxed iframes
  }
}

/**
 * Returns the default base URL for shareable PvP invite links.
 * Uses the current public origin/path when hosted on GitHub Pages or another public HTTPS origin,
 * and falls back to `PVP_PUBLISHED_APP_URL` in Node tests, localhost, or AI Studio preview iframes.
 */
export function getDefaultPvpInviteBaseUrl(): string {
  if (typeof window === 'undefined') {
    return PVP_PUBLISHED_APP_URL;
  }
  try {
    const { protocol, hostname, origin, pathname } = window.location;
    const isLocalHost =
      hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
    const isPreviewFrameHost =
      hostname.endsWith('.usercontent.goog') ||
      hostname.endsWith('.webcontainer.io') ||
      hostname.endsWith('.run.app') ||
      (hostname.includes('ai.studio') && hostname !== 'chronicles-of-lineria.ai.studio');
    if ((protocol === 'https:' || protocol === 'http:') && !isLocalHost && !isPreviewFrameHost) {
      return `${origin}${pathname}`;
    }
  } catch {
    // Fall through to published app URL
  }
  return PVP_PUBLISHED_APP_URL;
}

/**
 * Builds a shareable invite link using the active public deployment URL by default (never an internal
 * AI Studio preview/iframe URL), carrying the room code in both `?pvp=CODE` and `#pvp=CODE`.
 */
export function buildPvpInviteUrl(
  roomCode: string,
  baseHref: string = getDefaultPvpInviteBaseUrl()
): string {
  const cleanCode = normalizeRoomCode(roomCode);
  if (!baseHref) return `?pvp=${cleanCode}#pvp=${cleanCode}`;
  try {
    const url = new URL(baseHref);
    url.searchParams.set('pvp', cleanCode);
    url.hash = `pvp=${encodeURIComponent(cleanCode)}`;
    return url.toString();
  } catch {
    return `?pvp=${encodeURIComponent(cleanCode)}#pvp=${encodeURIComponent(cleanCode)}`;
  }
}

/**
 * Copies text to the clipboard with an execCommand fallback for restricted/iframe contexts.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to textarea fallback
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function buildPvpMailtoUrl(
  roomCode: string,
  hostName: string,
  mode: PvpRoomMode = 'blitz'
): string {
  const inviteUrl = buildPvpInviteUrl(roomCode);
  if (mode === 'free_duel') {
    const subject = encodeURIComponent(`Chronicles of Lineria — Free Duel Invite (${roomCode})`);
    const body = encodeURIComponent(
      `${hostName} challenges you to a custom-rules 1v1 Free Duel in Chronicles of Lineria!\n\n` +
        `Room Code: ${roomCode}\n` +
        `Join directly: ${inviteUrl}\n\n` +
        `All 100 cards unlocked · Custom rules & deck builder · Tactical 3-Zone Manual Duel!`
    );
    return `mailto:?subject=${subject}&body=${body}`;
  }
  const subject = encodeURIComponent(`Chronicles of Lineria — Friend Duel Invite (${roomCode})`);
  const body = encodeURIComponent(
    `${hostName} challenges you to a 1v1 Blitz Duel in Chronicles of Lineria!\n\n` +
      `Room Code: ${roomCode}\n` +
      `Join directly: ${inviteUrl}\n\n` +
      `5-minute Blitz Prep → 1-minute War Council Lock-In → Tactical 3-Zone Manual Duel!`
  );
  return `mailto:?subject=${subject}&body=${body}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isPvpRole(value: unknown): value is PvpRole {
  return value === 'host' || value === 'guest';
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isValidPvpTurnAction(value: unknown): value is PvpTurnAction {
  if (!isPlainObject(value)) return false;
  if (value.actor !== 'player' && value.actor !== 'enemy') return false;
  if (!Array.isArray(value.deployments)) return false;
  for (const dep of value.deployments) {
    if (!isPlainObject(dep)) return false;
    if (typeof dep.instanceId !== 'string' || !Number.isInteger(dep.slotIndex)) return false;
  }
  if (value.powerupUse !== undefined) {
    if (!isPlainObject(value.powerupUse)) return false;
    if (typeof value.powerupUse.powerupInstanceId !== 'string') return false;
    if (
      value.powerupUse.targetInstanceId !== undefined &&
      typeof value.powerupUse.targetInstanceId !== 'string'
    ) {
      return false;
    }
  }
  return true;
}

const VALID_FREE_DUEL_COST_CAPS = new Set<number>([30, 60, 100, 150]);
const VALID_FREE_DUEL_CARD_LEVELS = new Set<number>([0, 5, 10]);
const VALID_FREE_DUEL_STARS = new Set<number>([1, 2, 3, 4, 5]);
const VALID_FREE_DUEL_FACTIONS = new Set<string>(['kingdom', 'forest', 'earth', 'air']);
const VALID_FREE_DUEL_HERO_HP_MODES = new Set<string>(['fast', 'auto', 'epic']);
const VALID_FREE_DUEL_TURN_SECONDS = new Set<number>([20, 30, 45]);

function isValidFreeDuelRules(value: unknown): value is FreeDuelRules {
  if (!isPlainObject(value)) return false;
  if (
    value.costCap !== null &&
    (typeof value.costCap !== 'number' || !VALID_FREE_DUEL_COST_CAPS.has(value.costCap))
  ) {
    return false;
  }
  if (typeof value.cardLevel !== 'number' || !VALID_FREE_DUEL_CARD_LEVELS.has(value.cardLevel)) {
    return false;
  }
  if (value.starMode !== 'hierarchy' && value.starMode !== 'custom') return false;
  if (
    !Array.isArray(value.allowedStars) ||
    !value.allowedStars.every((s) => typeof s === 'number' && VALID_FREE_DUEL_STARS.has(s))
  ) {
    return false;
  }
  if (
    !Array.isArray(value.allowedFactions) ||
    !value.allowedFactions.every((f) => typeof f === 'string' && VALID_FREE_DUEL_FACTIONS.has(f))
  ) {
    return false;
  }
  if (typeof value.singleton !== 'boolean') return false;
  if (typeof value.mirrorMatch !== 'boolean') return false;
  if (!Number.isInteger(value.minCards) || !Number.isInteger(value.maxCards)) return false;
  if (typeof value.heroHpMode !== 'string' || !VALID_FREE_DUEL_HERO_HP_MODES.has(value.heroHpMode)) {
    return false;
  }
  if (
    value.duelTurnSeconds !== undefined &&
    (typeof value.duelTurnSeconds !== 'number' ||
      !VALID_FREE_DUEL_TURN_SECONDS.has(value.duelTurnSeconds))
  ) {
    return false;
  }
  return true;
}

/**
 * Runtime type guard validating incoming P2P JSON payloads against the `PvpMessage` protocol
 * so malformed or spoofed messages are dropped before reaching React state.
 */
export function isValidPvpMessage(value: unknown): value is PvpMessage {
  if (!isPlainObject(value) || typeof value.type !== 'string') {
    return false;
  }
  switch (value.type) {
    case 'JOIN':
      return (
        typeof value.name === 'string' &&
        isPvpRole(value.role) &&
        typeof value.gameVersion === 'string' &&
        (value.roomMode === undefined || value.roomMode === 'blitz' || value.roomMode === 'free_duel')
      );
    case 'NAME_UPDATE':
      return isPvpRole(value.role) && typeof value.name === 'string';
    case 'VERSION_MISMATCH':
      return typeof value.gameVersion === 'string';
    case 'LOBBY_CONFIG':
      return (
        isPlainObject(value.config) &&
        isFiniteNumber(value.config.prepSeconds) &&
        isFiniteNumber(value.config.campaignTokens) &&
        isFiniteNumber(value.config.startingGold) &&
        isFiniteNumber(value.config.lockInSeconds) &&
        isFiniteNumber(value.config.duelTurnSeconds)
      );
    case 'FREE_DUEL_CONFIG':
      return isValidFreeDuelRules(value.rules) && isFiniteNumber(value.duelTurnSeconds);
    case 'READY_TOGGLE':
      return isPvpRole(value.role) && typeof value.ready === 'boolean';
    case 'START_BLITZ':
      return (
        typeof value.gameVersion === 'string' &&
        isFiniteNumber(value.prepSeconds) &&
        isFiniteNumber(value.campaignTokens) &&
        isFiniteNumber(value.startingGold) &&
        isFiniteNumber(value.lockInSeconds) &&
        isFiniteNumber(value.duelTurnSeconds) &&
        isFiniteNumber(value.matchSeed)
      );
    case 'START_FREE_DUEL_BUILD':
      return (
        isValidFreeDuelRules(value.rules) &&
        isFiniteNumber(value.duelTurnSeconds) &&
        isFiniteNumber(value.matchSeed)
      );
    case 'FREE_DUEL_LOCK':
      return isPvpRole(value.role) && isStringArray(value.cardIds);
    case 'HEARTBEAT':
      return (
        (value.phase === 'prep' || value.phase === 'lockin') &&
        isFiniteNumber(value.remainingSeconds)
      );
    case 'PREP_STATUS':
      return (
        isPvpRole(value.role) &&
        isFiniteNumber(value.heroLevel) &&
        typeof value.readyEarly === 'boolean'
      );
    case 'LEGENDARY_PULL':
      return isPvpRole(value.role) && typeof value.name === 'string';
    case 'START_LOCKIN':
      return isFiniteNumber(value.lockInSeconds);
    case 'LOCK_IN':
      return isPvpRole(value.role) && isPlainObject(value.loadout);
    case 'LOADOUT_REJECTED':
      return typeof value.reason === 'string';
    case 'TURN_ACTION':
      return (
        Number.isInteger(value.seq) &&
        Number.isInteger(value.turn) &&
        typeof value.stateHash === 'string' &&
        isValidPvpTurnAction(value.action)
      );
    case 'TURN_ACK':
      return Number.isInteger(value.seq) && typeof value.stateHash === 'string';
    case 'PING':
    case 'PONG':
      return Number.isInteger(value.seq);
    case 'REMATCH':
      return isPvpRole(value.role) && typeof value.wantsRematch === 'boolean';
    default:
      return false;
  }
}

/**
 * Locks onto the active opponent peer and ignores join, message, and leave events from
 * other peers while connected. Releases the lock when the active opponent disconnects so
 * a legitimate reconnect with a new WebRTC peer ID is allowed.
 */
export class PvpPeerLockGate {
  private lockedPeerId: string | null = null;

  getLockedPeerId(): string | null {
    return this.lockedPeerId;
  }

  /**
   * Registers a peer joining. Returns true only for the first peer (or the already-locked peer).
   */
  acceptJoin(peerId: string): boolean {
    if (!peerId) return false;
    if (this.lockedPeerId === null) {
      this.lockedPeerId = peerId;
      return true;
    }
    return this.lockedPeerId === peerId;
  }

  /**
   * Checks whether an incoming message from `peerId` should be accepted.
   * If no peer was previously locked yet (message raced ahead of join event), locks onto `peerId`.
   */
  acceptMessage(peerId: string): boolean {
    if (!peerId) return false;
    if (this.lockedPeerId === null) {
      this.lockedPeerId = peerId;
      return true;
    }
    return this.lockedPeerId === peerId;
  }

  /**
   * Checks whether a leave event from `peerId` pertains to the locked opponent.
   * Releases the lock so the opponent can reconnect with a fresh WebRTC peer ID.
   */
  acceptLeave(peerId: string): boolean {
    if (this.lockedPeerId !== null && this.lockedPeerId === peerId) {
      this.lockedPeerId = null;
      return true;
    }
    return false;
  }

  reset(): void {
    this.lockedPeerId = null;
  }
}

function handlersOnSendError(onError: ((err: unknown) => void) | undefined, err: unknown): void {
  // Forward unexpected send failures to the caller so P2P issues are visible instead of silently dropped.
  if (onError) {
    onError(err);
  }
}

export interface PvpRoomHandlers {
  onPeerJoin?: (peerId: string) => void;
  onPeerLeave?: (peerId: string) => void;
  onMessage?: (msg: PvpMessage, peerId: string) => void;
  onError?: (err: unknown) => void;
}

export class PvpRoomTransport {
  readonly roomCode: string;
  private room: ReturnType<typeof joinRoom> | null = null;
  private sendRaw: ((data: string, targetPeerId?: string) => Promise<void>) | null = null;
  private closed = false;
  private peerLock = new PvpPeerLockGate();
  private lockedConnected = false;
  private onErrorHandler?: (err: unknown) => void;

  constructor(roomCode: string, handlers: PvpRoomHandlers) {
    this.roomCode = normalizeRoomCode(roomCode);
    this.onErrorHandler = handlers.onError;

    if (typeof window === 'undefined') {
      return;
    }

    try {
      const room = joinRoom({ appId: APP_ID }, this.roomCode);
      this.room = room;
      const channel = room.makeAction<string>('pvp');
      this.sendRaw = (data: string, targetPeerId?: string) =>
        targetPeerId ? channel.send(data, { target: targetPeerId }) : channel.send(data);

      channel.onMessage((payload, ctx) => {
        if (this.closed) return;
        if (!this.peerLock.acceptMessage(ctx.peerId)) return;
        this.lockedConnected = true;
        try {
          const parsed: unknown = JSON.parse(payload);
          if (isValidPvpMessage(parsed)) {
            handlers.onMessage?.(parsed, ctx.peerId);
          }
        } catch {
          // Ignore unparseable JSON payloads from remote peer
        }
      });

      room.onPeerJoin((ctx) => {
        if (this.closed) return;
        if (!this.peerLock.acceptJoin(ctx.peerId)) return;
        this.lockedConnected = true;
        handlers.onPeerJoin?.(ctx.peerId);
      });

      room.onPeerLeave((ctx) => {
        if (this.closed) return;
        if (!this.peerLock.acceptLeave(ctx.peerId)) return;
        this.lockedConnected = false;
        handlers.onPeerLeave?.(ctx.peerId);
      });

      room.onError((err) => {
        if (this.closed) return;
        handlers.onError?.(err);
      });
    } catch (err) {
      handlers.onError?.(err);
    }
  }

  getLockedPeerId(): string | null {
    return this.peerLock.getLockedPeerId();
  }

  getPeerCount(): number {
    return this.lockedConnected ? 1 : 0;
  }

  send(msg: PvpMessage): void {
    if (this.closed || !this.sendRaw || !this.lockedConnected) return;
    const lockedPeer = this.peerLock.getLockedPeerId();
    if (!lockedPeer) return;
    try {
      const activePeers = this.room?.getPeers?.();
      if (activePeers && !(lockedPeer in activePeers)) {
        return;
      }
      void Promise.resolve(this.sendRaw(JSON.stringify(msg), lockedPeer)).catch((err) => {
        if (!this.closed) {
          handlersOnSendError(this.onErrorHandler, err);
        }
      });
    } catch (err) {
      if (!this.closed) {
        handlersOnSendError(this.onErrorHandler, err);
      }
    }
  }

  leave(): void {
    if (this.closed) return;
    this.closed = true;
    this.lockedConnected = false;
    this.peerLock.reset();
    if (this.room) {
      try {
        void Promise.resolve(this.room.leave()).catch(() => {
          // Ignore async cleanup errors
        });
      } catch {
        // Ignore cleanup errors
      }
      this.room = null;
    }
    this.sendRaw = null;
  }
}
