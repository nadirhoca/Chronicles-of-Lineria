import type { PvpTurnAction } from './pvpEngine';

export const PVP_DISCONNECT_TIMEOUT_SECONDS = 60;

export interface PvpDisconnectState {
  disconnectedSinceMs: number | null;
  timedOut: boolean;
  elapsedSeconds: number;
  remainingSeconds: number;
}

export function createPvpDisconnectState(
  timeoutSeconds = PVP_DISCONNECT_TIMEOUT_SECONDS
): PvpDisconnectState {
  return {
    disconnectedSinceMs: null,
    timedOut: false,
    elapsedSeconds: 0,
    remainingSeconds: timeoutSeconds,
  };
}

/**
 * Pure disconnect timer transition. Once timed out (60s continuous disconnect),
 * `timedOut` remains true so the duel stays ended for Claim win / Leave.
 */
export function updatePvpDisconnectState(
  prev: PvpDisconnectState,
  peerConnected: boolean,
  nowMs: number,
  timeoutSeconds = PVP_DISCONNECT_TIMEOUT_SECONDS
): PvpDisconnectState {
  if (prev.timedOut) {
    return prev;
  }
  if (peerConnected) {
    if (prev.disconnectedSinceMs === null && prev.elapsedSeconds === 0) {
      return prev;
    }
    return {
      disconnectedSinceMs: null,
      timedOut: false,
      elapsedSeconds: 0,
      remainingSeconds: timeoutSeconds,
    };
  }
  const since = prev.disconnectedSinceMs ?? nowMs;
  const elapsedSeconds = Math.max(0, (nowMs - since) / 1000);
  const timedOut = elapsedSeconds >= timeoutSeconds;
  return {
    disconnectedSinceMs: since,
    timedOut,
    elapsedSeconds,
    remainingSeconds: Math.max(0, timeoutSeconds - elapsedSeconds),
  };
}

export interface PvpTurnActionPacket {
  seq: number;
  turn: number;
  action: PvpTurnAction;
  stateHash: string;
}

export interface PvpTurnAckPacket {
  seq: number;
  stateHash: string;
}

export interface PvpSyncDesyncInfo {
  seq: number;
  turn: number;
  localHash: string;
  remoteHash: string;
}

export type ReceiveTurnActionResult =
  | { status: 'desynced'; info: PvpSyncDesyncInfo }
  | { status: 'duplicate'; ack: PvpTurnAckPacket }
  | { status: 'out_of_order' }
  | { status: 'ignored' }
  | { status: 'applied'; ack: PvpTurnAckPacket; stateHash: string }
  | { status: 'mismatch'; ack: PvpTurnAckPacket; info: PvpSyncDesyncInfo };

export type ReceiveTurnAckResult =
  | { status: 'desynced'; info: PvpSyncDesyncInfo }
  | { status: 'acked' }
  | { status: 'mismatch'; info: PvpSyncDesyncInfo };

/**
 * Pure, deterministic turn numbering, resend queue, duplicate-suppression,
 * and post-turn state hash comparator for lockstep Friend PvP duels.
 */
export class PvpTurnSyncController {
  private nextExpectedSeq = 1;
  private recordedHashes = new Map<number, string>();
  private pendingOutgoing = new Map<number, PvpTurnActionPacket>();
  private acknowledgedOutgoing = new Set<number>();
  private desyncInfo: PvpSyncDesyncInfo | null = null;

  getNextExpectedSeq(): number {
    return this.nextExpectedSeq;
  }

  getDesyncInfo(): PvpSyncDesyncInfo | null {
    return this.desyncInfo;
  }

  isDesynced(): boolean {
    return this.desyncInfo !== null;
  }

  hasPendingResends(): boolean {
    return !this.desyncInfo && this.pendingOutgoing.size > 0;
  }

  getPendingResends(): PvpTurnActionPacket[] {
    if (this.desyncInfo) return [];
    return Array.from(this.pendingOutgoing.values());
  }

  isAcknowledged(seq: number): boolean {
    return this.acknowledgedOutgoing.has(seq);
  }

  /**
   * Records a locally executed turn (local player's action), assigns sequential `seq`,
   * stores its post-turn state hash, and queues it for resend until ACKed.
   */
  recordLocalTurn(
    turn: number,
    action: PvpTurnAction,
    stateHash: string
  ): PvpTurnActionPacket | null {
    if (this.desyncInfo) return null;
    if (turn !== this.nextExpectedSeq) return null;

    const seq = this.nextExpectedSeq;
    const packet: PvpTurnActionPacket = { seq, turn, action, stateHash };
    this.recordedHashes.set(seq, stateHash);
    this.pendingOutgoing.set(seq, packet);
    this.nextExpectedSeq += 1;
    return packet;
  }

  /**
   * Handles an incoming numbered rival turn action:
   * - Duplicate `seq`: ignored without re-applying, re-emits cached ACK so sender stops resending.
   * - Out-of-order `seq`: ignored until expected turn is reached.
   * - Expected `seq`: applies via `applyTurn`, compares post-turn `stateHash`, emits ACK,
   *   and halts on hash mismatch.
   */
  receiveTurnAction(
    packet: PvpTurnActionPacket,
    applyTurn: (action: PvpTurnAction, turn: number) => string | null
  ): ReceiveTurnActionResult {
    if (this.desyncInfo) {
      return { status: 'desynced', info: this.desyncInfo };
    }

    const existingHash = this.recordedHashes.get(packet.seq);
    if (existingHash !== undefined) {
      return {
        status: 'duplicate',
        ack: { seq: packet.seq, stateHash: existingHash },
      };
    }

    if (packet.seq !== this.nextExpectedSeq) {
      return { status: 'out_of_order' };
    }

    const localHash = applyTurn(packet.action, packet.turn);
    if (localHash === null) {
      return { status: 'ignored' };
    }

    this.recordedHashes.set(packet.seq, localHash);
    this.nextExpectedSeq += 1;

    const ack: PvpTurnAckPacket = { seq: packet.seq, stateHash: localHash };
    if (localHash !== packet.stateHash) {
      this.desyncInfo = {
        seq: packet.seq,
        turn: packet.turn,
        localHash,
        remoteHash: packet.stateHash,
      };
      this.pendingOutgoing.clear();
      return { status: 'mismatch', ack, info: this.desyncInfo };
    }

    return { status: 'applied', ack, stateHash: localHash };
  }

  /**
   * Handles an incoming ACK for a locally sent turn action:
   * - Stops resending `ack.seq`.
   * - Compares rival's post-turn hash against our recorded local hash.
   */
  receiveTurnAck(ack: PvpTurnAckPacket): ReceiveTurnAckResult {
    this.pendingOutgoing.delete(ack.seq);
    this.acknowledgedOutgoing.add(ack.seq);

    if (this.desyncInfo) {
      return { status: 'desynced', info: this.desyncInfo };
    }

    const localHash = this.recordedHashes.get(ack.seq);
    if (localHash !== undefined && localHash !== ack.stateHash) {
      this.desyncInfo = {
        seq: ack.seq,
        turn: ack.seq,
        localHash,
        remoteHash: ack.stateHash,
      };
      this.pendingOutgoing.clear();
      return { status: 'mismatch', info: this.desyncInfo };
    }

    return { status: 'acked' };
  }
}
