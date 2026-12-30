import { joinRoom } from 'trystero';
import type { PvpPlayerConfig, PvpTurnAction } from '../engine/pvpEngine';

const APP_ID = 'chronicles-of-lineria-pvp-v1';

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
  | { type: 'JOIN'; name: string; role: PvpRole }
  | { type: 'LOBBY_CONFIG'; config: PvpLobbyConfig }
  | { type: 'READY_TOGGLE'; role: PvpRole; ready: boolean }
  | {
      type: 'START_BLITZ';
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
  | { type: 'TURN_ACTION'; turn: number; action: PvpTurnAction }
  | { type: 'PING'; seq: number }
  | { type: 'PONG'; seq: number }
  | { type: 'REMATCH'; role: PvpRole; wantsRematch: boolean };

export function generateRoomCode(): string {
  const n = Math.floor(1000 + Math.random() * 9000);
  return `LIN-${n}`;
}

export function normalizeRoomCode(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (/^\d{4}$/.test(cleaned)) {
    return `LIN-${cleaned}`;
  }
  return cleaned;
}

export function isValidRoomCode(code: string): boolean {
  return /^LIN-[A-Z0-9]{4,8}$/.test(code);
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

export interface PvpRoomHandlers {
  onPeerJoin?: (peerId: string) => void;
  onPeerLeave?: (peerId: string) => void;
  onMessage?: (msg: PvpMessage, peerId: string) => void;
  onError?: (err: unknown) => void;
}

export class PvpRoomTransport {
  readonly roomCode: string;
  private room: ReturnType<typeof joinRoom> | null = null;
  private sendRaw: ((data: string) => Promise<void>) | null = null;
  private closed = false;
  private peerIds = new Set<string>();

  constructor(roomCode: string, handlers: PvpRoomHandlers) {
    this.roomCode = normalizeRoomCode(roomCode);

    if (typeof window === 'undefined') {
      return;
    }

    try {
      const room = joinRoom({ appId: APP_ID }, this.roomCode);
      this.room = room;
      const channel = room.makeAction<string>('pvp');
      this.sendRaw = (data: string) => channel.send(data);

      channel.onMessage((payload, ctx) => {
        if (this.closed) return;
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
        this.peerIds.add(ctx.peerId);
        handlers.onPeerJoin?.(ctx.peerId);
      });

      room.onPeerLeave((ctx) => {
        if (this.closed) return;
        this.peerIds.delete(ctx.peerId);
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

  getPeerCount(): number {
    return this.peerIds.size;
  }

  send(msg: PvpMessage): void {
    if (this.closed || !this.sendRaw) return;
    try {
      void this.sendRaw(JSON.stringify(msg));
    } catch {
      // Best-effort P2P send
    }
  }

  leave(): void {
    if (this.closed) return;
    this.closed = true;
    this.peerIds.clear();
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
