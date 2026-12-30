import { joinRoom } from 'trystero';
import pkg from '../../package.json';
import type { PvpPlayerConfig, PvpTurnAction } from '../engine/pvpEngine';

const APP_ID = 'chronicles-of-lineria-pvp-v1';

export const PVP_GAME_VERSION: string = pkg.version;
export const PVP_ROOM_CODE_LENGTH = 6;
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

export type PvpMessage =
  | { type: 'JOIN'; name: string; role: PvpRole; gameVersion: string }
  | { type: 'VERSION_MISMATCH'; gameVersion: string }
  | { type: 'LOBBY_CONFIG'; config: PvpLobbyConfig }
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
  | { type: 'HEARTBEAT'; phase: 'prep' | 'lockin'; remainingSeconds: number }
  | { type: 'PREP_STATUS'; role: PvpRole; heroLevel: number; readyEarly: boolean }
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

export function getPvpCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('pvp');
    if (!raw) return null;
    const norm = normalizeRoomCode(raw);
    return isValidRoomCode(norm) ? norm : null;
  } catch {
    return null;
  }
}

export function clearPvpCodeFromUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('pvp')) {
      url.searchParams.delete('pvp');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  } catch {
    // Ignore history API errors in sandboxed iframes
  }
}

export function buildPvpInviteUrl(roomCode: string): string {
  if (typeof window === 'undefined') return `?pvp=${roomCode}`;
  return `${window.location.origin}${window.location.pathname}?pvp=${encodeURIComponent(roomCode)}`;
}

export function buildPvpMailtoUrl(roomCode: string, hostName: string): string {
  const inviteUrl = buildPvpInviteUrl(roomCode);
  const subject = encodeURIComponent(`Chronicles of Lineria — Friend Duel Invite (${roomCode})`);
  const body = encodeURIComponent(
    `${hostName} challenges you to a 1v1 Blitz Duel in Chronicles of Lineria!\n\n` +
      `Room Code: ${roomCode}\n` +
      `Join directly: ${inviteUrl}\n\n` +
      `5-minute Blitz Prep → 1-minute War Council Lock-In → Tactical 3-Zone Manual Duel!`
  );
  return `mailto:?subject=${subject}&body=${body}`;
}

/**
 * Locks onto the very first opponent peer who joins a room and strictly ignores
 * join, message, and leave events from all other peers for the session.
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
   */
  acceptLeave(peerId: string): boolean {
    return this.lockedPeerId !== null && this.lockedPeerId === peerId;
  }

  reset(): void {
    this.lockedPeerId = null;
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

  constructor(roomCode: string, handlers: PvpRoomHandlers) {
    this.roomCode = normalizeRoomCode(roomCode);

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
        try {
          const parsed = JSON.parse(payload) as PvpMessage;
          if (parsed && typeof parsed.type === 'string') {
            handlers.onMessage?.(parsed, ctx.peerId);
          }
        } catch {
          // Ignore malformed payloads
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
    if (this.closed || !this.sendRaw) return;
    try {
      const lockedPeer = this.peerLock.getLockedPeerId();
      void this.sendRaw(JSON.stringify(msg), lockedPeer ?? undefined);
    } catch {
      // Best-effort P2P send
    }
  }

  leave(): void {
    if (this.closed) return;
    this.closed = true;
    this.lockedConnected = false;
    this.peerLock.reset();
    if (this.room) {
      try {
        void this.room.leave();
      } catch {
        // Ignore cleanup errors
      }
      this.room = null;
    }
    this.sendRaw = null;
  }
}
