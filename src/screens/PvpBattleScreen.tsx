import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Eye,
  Heart,
  LogOut,
  RotateCcw,
  ScrollText,
  Shield,
  Skull,
  Sparkles,
  Swords,
  Trophy,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import type { BattleCardUnit, BattleState } from '../types/game';
import { cardImageUrl, getCard } from '../data';
import { PVP_POWERUP_BY_ID } from '../data/pvpPowerups';
import {
  createPvpBattle,
  createSafeTimeoutAction,
  getPvpBattleSummary,
  hashPvpBattleState,
  PVP_ARENA_SLOTS,
  PVP_WAIT_ZONE_CAP,
  stepPvpTurnDetailed,
  type PvpBattleState,
  type PvpDeploymentCommand,
  type PvpPlayerConfig,
  type PvpPowerupUse,
  type PvpTurnAction,
} from '../engine/pvpEngine';
import {
  createPvpDisconnectState,
  PVP_DISCONNECT_TIMEOUT_SECONDS,
  PvpTurnSyncController,
  updatePvpDisconnectState,
  type PvpDisconnectState,
  type PvpSyncDesyncInfo,
  type PvpTurnAckPacket,
  type PvpTurnActionPacket,
} from '../engine/pvpSync';
import { chooseAiPvpTurnAction } from '../engine/pvpAi';
import {
  findUnitByInstanceId,
  opponentOf,
  type BattleSide,
  type BattleVisualEvent,
} from '../engine/skillResolver';
import { useGameStore } from '../store/useGameStore';
import { BattleUnitTile } from '../components/BattleUnitTile';
import { PvpLegendaryAlertOverlay } from '../components/PvpLegendaryAlertOverlay';
import {
  CardInspectModal,
  describeStatus,
  type StatusInspectInfo,
} from '../components/CardFace';
import { playBattleTurnSfx, playSfx } from '../utils/sfx';

export interface IncomingPvpTurnEnvelope {
  packet: PvpTurnActionPacket;
  arrivalId: number;
}

export interface IncomingPvpAckEnvelope {
  ack: PvpTurnAckPacket;
  arrivalId: number;
}

interface PvpBattleScreenProps {
  matchSeed: number;
  hostConfig: PvpPlayerConfig;
  guestConfig: PvpPlayerConfig;
  localSide: BattleSide;
  duelTurnSeconds: number;
  isAiPractice: boolean;
  peerConnected: boolean;
  incomingAction: IncomingPvpTurnEnvelope | null;
  incomingAck: IncomingPvpAckEnvelope | null;
  rivalWantsRematch: boolean;
  localWantsRematch: boolean;
  onSendTurnAction: (packet: PvpTurnActionPacket) => void;
  onSendTurnAck: (ack: PvpTurnAckPacket) => void;
  onRequestRematch: () => void;
  onExitToMenu: () => void;
}

export function PvpBattleScreen({
  matchSeed,
  hostConfig,
  guestConfig,
  localSide,
  duelTurnSeconds,
  isAiPractice,
  peerConnected,
  incomingAction,
  incomingAck,
  rivalWantsRematch,
  localWantsRematch,
  onSendTurnAction,
  onSendTurnAck,
  onRequestRematch,
  onExitToMenu,
}: PvpBattleScreenProps) {
  const sfxEnabled = useGameStore((s) => s.sfxEnabled);
  const rivalSide: BattleSide = opponentOf(localSide);

  const [battle, setBattle] = useState<PvpBattleState>(() =>
    createPvpBattle(matchSeed, hostConfig, guestConfig)
  );
  const battleRef = useRef<PvpBattleState>(battle);
  battleRef.current = battle;

  const syncControllerRef = useRef<PvpTurnSyncController>(new PvpTurnSyncController());
  const [desyncInfo, setDesyncInfo] = useState<PvpSyncDesyncInfo | null>(null);
  const [disconnectState, setDisconnectState] = useState<PvpDisconnectState>(() =>
    createPvpDisconnectState(PVP_DISCONNECT_TIMEOUT_SECONDS)
  );
  const [claimedDisconnectWin, setClaimedDisconnectWin] = useState(false);

  const [lastEvents, setLastEvents] = useState<BattleVisualEvent[]>([]);
  const [animKey, setAnimKey] = useState(0);

  // Manual Turn staging state
  const [selectedHandId, setSelectedHandId] = useState<string | null>(null);
  const [stagedDeployments, setStagedDeployments] = useState<PvpDeploymentCommand[]>([]);
  const [stagedPowerup, setStagedPowerup] = useState<PvpPowerupUse | null>(null);
  const [armedPowerup, setArmedPowerup] = useState<{
    instanceId: string;
    effect: 'haste_queue' | 'ally_shield';
  } | null>(null);

  // UI overlays
  const [logOpen, setLogOpen] = useState(false);
  const [inspectUnitId, setInspectUnitId] = useState<string | null>(null);
  const [inspectStatus, setInspectStatus] = useState<StatusInspectInfo | null>(null);
  const [summaryTab, setSummaryTab] = useState<'self' | 'rival'>('self');
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);
  const [rivalLegendaryDeploy, setRivalLegendaryDeploy] = useState<{
    id: number;
    opponentName: string;
  } | null>(null);
  const legendaryAlertSeqRef = useRef(0);

  // Clock-skew-proof per-turn timer via performance.now()
  const turnDeadlineRef = useRef<number>(performance.now() + duelTurnSeconds * 1000);
  const [turnRemaining, setTurnRemaining] = useState<number>(duelTurnSeconds);
  const submittedTurnRef = useRef<number>(0);
  const winnerSfxPlayedRef = useRef(false);

  const effectiveWinner: BattleSide | null =
    battle.winner ?? (claimedDisconnectWin ? localSide : null);
  const duelHalted =
    effectiveWinner !== null || desyncInfo !== null || disconnectState.timedOut;

  const isMyTurn = !duelHalted && battle.activePlayer === localSide;
  const selfState = battle.players[localSide];
  const rivalState = battle.players[rivalSide];

  const hasOverdriveStaged = useMemo(() => {
    if (!stagedPowerup) return false;
    const owned = selfState.powerups.find((p) => p.instanceId === stagedPowerup.powerupInstanceId);
    return owned?.powerupId === 'tactical_overdrive';
  }, [stagedPowerup, selfState.powerups]);

  const maxDeploysThisTurn = hasOverdriveStaged ? 2 : 1;

  // Reset staging and turn timer whenever turn advances
  useEffect(() => {
    setSelectedHandId(null);
    setStagedDeployments([]);
    setStagedPowerup(null);
    setArmedPowerup(null);
    turnDeadlineRef.current = performance.now() + duelTurnSeconds * 1000;
    setTurnRemaining(duelTurnSeconds);
  }, [battle.turn, duelTurnSeconds]);

  // Victory / Defeat SFX once
  useEffect(() => {
    if (!effectiveWinner || winnerSfxPlayedRef.current || desyncInfo) return;
    winnerSfxPlayedRef.current = true;
    playSfx(effectiveWinner === localSide ? 'victory' : 'defeat', sfxEnabled);
  }, [effectiveWinner, localSide, sfxEnabled, desyncInfo]);

  // 60-second rival disconnect monitor (P2P mode only)
  useEffect(() => {
    if (isAiPractice || effectiveWinner !== null || desyncInfo !== null) return;
    setDisconnectState((prev) =>
      updatePvpDisconnectState(prev, peerConnected, performance.now(), PVP_DISCONNECT_TIMEOUT_SECONDS)
    );
    if (peerConnected) return;

    const id = window.setInterval(() => {
      setDisconnectState((prev) =>
        updatePvpDisconnectState(prev, false, performance.now(), PVP_DISCONNECT_TIMEOUT_SECONDS)
      );
    }, 250);
    return () => window.clearInterval(id);
  }, [isAiPractice, peerConnected, effectiveWinner, desyncInfo]);

  // Execute a validated turn synchronously and return its deterministic post-turn state hash
  const executeTurn = useCallback(
    (action: PvpTurnAction, expectedTurn: number): string | null => {
      const prev = battleRef.current;
      if (
        prev.winner !== null ||
        prev.turn !== expectedTurn ||
        prev.activePlayer !== action.actor ||
        submittedTurnRef.current >= expectedTurn
      ) {
        return null;
      }
      submittedTurnRef.current = expectedTurn;
      const res = stepPvpTurnDetailed(prev, action);
      battleRef.current = res.state;
      setBattle(res.state);
      setLastEvents(res.events);
      setAnimKey((k) => k + 1);
      playBattleTurnSfx(res.events, sfxEnabled);
      if (action.actor === rivalSide) {
        const deployedFiveStar = res.events.some((ev) => {
          if (ev.type !== 'deploy' || !ev.targetInstanceId) return false;
          const unit = res.state.players[rivalSide].battlefield.find(
            (u) => u && u.instanceId === ev.targetInstanceId
          );
          return Boolean(unit && getCard(unit.definitionId).stars === 5);
        });
        if (deployedFiveStar) {
          legendaryAlertSeqRef.current += 1;
          setRivalLegendaryDeploy({
            id: legendaryAlertSeqRef.current,
            opponentName: res.state.players[rivalSide].name,
          });
        }
      }
      return hashPvpBattleState(res.state);
    },
    [rivalSide, sfxEnabled]
  );

  // Submit local player's staged turn action with sequence numbering & post-turn state hash
  const handleConfirmTurn = useCallback(
    (isTimeout = false) => {
      if (!isMyTurn || submittedTurnRef.current >= battleRef.current.turn) return;
      const currentBattle = battleRef.current;
      const action: PvpTurnAction = isTimeout
        ? stagedDeployments.length > 0 || stagedPowerup
          ? {
              actor: localSide,
              deployments: stagedDeployments.slice(0, maxDeploysThisTurn),
              ...(stagedPowerup ? { powerupUse: stagedPowerup } : {}),
            }
          : createSafeTimeoutAction(currentBattle)
        : {
            actor: localSide,
            deployments: stagedDeployments.slice(0, maxDeploysThisTurn),
            ...(stagedPowerup ? { powerupUse: stagedPowerup } : {}),
          };

      const turnNum = currentBattle.turn;
      const postHash = executeTurn(action, turnNum);
      if (!postHash) return;

      const packet = syncControllerRef.current.recordLocalTurn(turnNum, action, postHash);
      if (packet && !isAiPractice) {
        onSendTurnAction(packet);
      }
    },
    [
      isMyTurn,
      localSide,
      stagedDeployments,
      stagedPowerup,
      maxDeploysThisTurn,
      executeTurn,
      isAiPractice,
      onSendTurnAction,
    ]
  );

  // Keep latest confirm handler in ref for timeout callback
  const confirmTurnRef = useRef(handleConfirmTurn);
  confirmTurnRef.current = handleConfirmTurn;

  // Per-turn local countdown interval
  useEffect(() => {
    if (duelHalted) return;
    const id = window.setInterval(() => {
      const left = Math.max(0, (turnDeadlineRef.current - performance.now()) / 1000);
      setTurnRemaining(left);
      if (
        left <= 0 &&
        battleRef.current.activePlayer === localSide &&
        submittedTurnRef.current < battleRef.current.turn
      ) {
        confirmTurnRef.current(true);
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [duelHalted, battle.turn, localSide]);

  // Periodically resend any unacknowledged outgoing TURN_ACTION packets until ACKed
  useEffect(() => {
    if (isAiPractice || desyncInfo !== null || disconnectState.timedOut) return;
    const id = window.setInterval(() => {
      const pending = syncControllerRef.current.getPendingResends();
      for (const packet of pending) {
        onSendTurnAction(packet);
      }
    }, 1200);
    return () => window.clearInterval(id);
  }, [isAiPractice, desyncInfo, disconnectState.timedOut, onSendTurnAction]);

  // Handle incoming numbered P2P rival turn action (ignore repeats, send ACK, compare state hash)
  const lastHandledActionIdRef = useRef<number>(0);
  useEffect(() => {
    if (!incomingAction || incomingAction.arrivalId === lastHandledActionIdRef.current) return;
    lastHandledActionIdRef.current = incomingAction.arrivalId;
    if (isAiPractice || disconnectState.timedOut) return;

    const { packet } = incomingAction;
    if (packet.action.actor !== rivalSide) return;

    const result = syncControllerRef.current.receiveTurnAction(packet, (action, turn) =>
      executeTurn(action, turn)
    );

    if (result.status === 'duplicate') {
      // Re-send cached ACK so rival stops resending, without re-applying the turn
      onSendTurnAck(result.ack);
      return;
    }

    if (result.status === 'applied') {
      onSendTurnAck(result.ack);
      return;
    }

    if (result.status === 'mismatch') {
      onSendTurnAck(result.ack);
      setDesyncInfo(result.info);
    }
  }, [incomingAction, isAiPractice, disconnectState.timedOut, rivalSide, executeTurn, onSendTurnAck]);

  // Handle incoming TURN_ACK (stops resending and checks state hash match)
  const lastHandledAckIdRef = useRef<number>(0);
  useEffect(() => {
    if (!incomingAck || incomingAck.arrivalId === lastHandledAckIdRef.current) return;
    lastHandledAckIdRef.current = incomingAck.arrivalId;
    if (isAiPractice) return;

    const result = syncControllerRef.current.receiveTurnAck(incomingAck.ack);
    if (result.status === 'mismatch') {
      setDesyncInfo(result.info);
    }
  }, [incomingAck, isAiPractice]);

  // Solo Practice AI turn automation
  useEffect(() => {
    if (!isAiPractice || duelHalted) return;
    if (battle.activePlayer !== rivalSide) return;
    const turnNum = battle.turn;
    const timer = window.setTimeout(() => {
      const currentBattle = battleRef.current;
      const aiAction = chooseAiPvpTurnAction(currentBattle);
      const postHash = executeTurn(aiAction, turnNum);
      if (postHash) {
        syncControllerRef.current.recordLocalTurn(turnNum, aiAction, postHash);
      }
    }, 780);
    return () => window.clearTimeout(timer);
  }, [isAiPractice, duelHalted, battle.turn, battle.activePlayer, rivalSide, executeTurn]);

  // Staging helpers
  const stagedBySlot = useMemo(() => {
    const map = new Map<number, PvpDeploymentCommand>();
    for (const d of stagedDeployments) map.set(d.slotIndex, d);
    return map;
  }, [stagedDeployments]);

  const stagedByCard = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of stagedDeployments) map.set(d.instanceId, d.slotIndex);
    return map;
  }, [stagedDeployments]);

  const handleSelectHandCard = (instanceId: string) => {
    if (!isMyTurn) return;
    setArmedPowerup(null);

    // If already staged, unstage it
    if (stagedByCard.has(instanceId)) {
      setStagedDeployments((prev) => prev.filter((d) => d.instanceId !== instanceId));
      setSelectedHandId(null);
      playSfx('click', sfxEnabled);
      return;
    }

    if (stagedDeployments.length >= maxDeploysThisTurn) {
      // Replace the most recent staged deployment slot selection by letting user select a card
      setSelectedHandId((prev) => (prev === instanceId ? null : instanceId));
      playSfx('click', sfxEnabled);
      return;
    }

    setSelectedHandId((prev) => (prev === instanceId ? null : instanceId));
    playSfx('click', sfxEnabled);
  };

  const handleSelectArenaSlot = (slotIndex: number) => {
    if (!isMyTurn) return;
    const existingUnit = selfState.battlefield[slotIndex];

    // If Iron Ward is armed, clicking a living ally targets it
    if (armedPowerup?.effect === 'ally_shield') {
      if (existingUnit && existingUnit.currentHp > 0) {
        setStagedPowerup({
          powerupInstanceId: armedPowerup.instanceId,
          targetInstanceId: existingUnit.instanceId,
        });
        setArmedPowerup(null);
        playSfx('buff', sfxEnabled);
      }
      return;
    }

    // If slot is occupied by a live unit, inspect it
    if (existingUnit) {
      setInspectUnitId(existingUnit.instanceId);
      return;
    }

    // If slot has a staged deployment and no new card selected, unstage it
    if (stagedBySlot.has(slotIndex) && !selectedHandId) {
      setStagedDeployments((prev) => prev.filter((d) => d.slotIndex !== slotIndex));
      playSfx('click', sfxEnabled);
      return;
    }

    // Place selected Wait Zone card into this empty slot
    if (selectedHandId) {
      setStagedDeployments((prev) => {
        const filtered = prev.filter(
          (d) => d.instanceId !== selectedHandId && d.slotIndex !== slotIndex
        );
        if (filtered.length >= maxDeploysThisTurn) {
          filtered.shift();
        }
        return [...filtered, { instanceId: selectedHandId, slotIndex }];
      });
      setSelectedHandId(null);
      playSfx('deploy', sfxEnabled);
    }
  };

  const handleTogglePowerup = (powerupInstanceId: string, powerupId: string) => {
    if (!isMyTurn) return;
    const def = PVP_POWERUP_BY_ID[powerupId];
    if (!def) return;

    // Clicking an already staged powerup cancels it
    if (stagedPowerup?.powerupInstanceId === powerupInstanceId) {
      setStagedPowerup(null);
      setArmedPowerup(null);
      if (def.effectType === 'extra_deploy') {
        setStagedDeployments((prev) => prev.slice(0, 1));
      }
      playSfx('click', sfxEnabled);
      return;
    }

    if (def.effectType === 'extra_deploy' || def.effectType === 'hero_heal') {
      setArmedPowerup(null);
      setStagedPowerup({ powerupInstanceId });
      playSfx('buff', sfxEnabled);
      return;
    }

    if (def.effectType === 'cd_reduce') {
      const cooling = selfState.deck.filter((u) => u.currentCD > 0);
      if (cooling.length === 0) return;
      if (cooling.length === 1) {
        setArmedPowerup(null);
        setStagedPowerup({ powerupInstanceId, targetInstanceId: cooling[0].instanceId });
        playSfx('buff', sfxEnabled);
      } else {
        setSelectedHandId(null);
        setArmedPowerup({ instanceId: powerupInstanceId, effect: 'haste_queue' });
        playSfx('click', sfxEnabled);
      }
      return;
    }

    if (def.effectType === 'unit_shield') {
      const allies = selfState.battlefield.filter((u): u is BattleCardUnit => u !== null && u.currentHp > 0);
      if (allies.length === 0) return;
      if (allies.length === 1) {
        setArmedPowerup(null);
        setStagedPowerup({ powerupInstanceId, targetInstanceId: allies[0].instanceId });
        playSfx('buff', sfxEnabled);
      } else {
        setSelectedHandId(null);
        setArmedPowerup({ instanceId: powerupInstanceId, effect: 'ally_shield' });
        playSfx('click', sfxEnabled);
      }
    }
  };

  const handleSelectCoolingCard = (unit: BattleCardUnit) => {
    if (armedPowerup?.effect === 'haste_queue' && unit.currentCD > 0) {
      setStagedPowerup({
        powerupInstanceId: armedPowerup.instanceId,
        targetInstanceId: unit.instanceId,
      });
      setArmedPowerup(null);
      playSfx('buff', sfxEnabled);
      return;
    }
    setInspectUnitId(unit.instanceId);
  };

  // Live unit inspection
  const inspectUnit = useMemo(() => {
    if (!inspectUnitId) return null;
    return findUnitByInstanceId(battle as unknown as BattleState, inspectUnitId) ?? null;
  }, [battle, inspectUnitId]);

  const inspectUnitAllies = useMemo(() => {
    if (!inspectUnit) return undefined;
    const ownerSide = inspectUnit.owner;
    return battle.players[ownerSide].battlefield.filter(
      (u): u is BattleCardUnit => u !== null && u.currentHp > 0
    );
  }, [battle, inspectUnit]);

  // Hero damage/heal floating events
  const rivalHeroEvents = lastEvents.filter(
    (e) => (e.type === 'hero_damage' || e.type === 'hero_heal') && e.targetSide === rivalSide
  );
  const selfHeroEvents = lastEvents.filter(
    (e) => (e.type === 'hero_damage' || e.type === 'hero_heal') && e.targetSide === localSide
  );

  // Post-battle summary mapped to perspective
  const battleSummary = useMemo(() => {
    if (!effectiveWinner) return null;
    return getPvpBattleSummary(battle);
  }, [battle, effectiveWinner]);

  const selfHpPct = Math.max(0, Math.min(100, Math.round((selfState.currentHp / selfState.maxHp) * 100)));
  const rivalHpPct = Math.max(
    0,
    Math.min(100, Math.round((rivalState.currentHp / rivalState.maxHp) * 100))
  );

  const timerUrgent = turnRemaining <= 8;

  const stagedPowerupLabel = useMemo(() => {
    if (!stagedPowerup) return null;
    const owned = selfState.powerups.find((p) => p.instanceId === stagedPowerup.powerupInstanceId);
    const def = owned ? PVP_POWERUP_BY_ID[owned.powerupId] : undefined;
    return def?.name ?? null;
  }, [stagedPowerup, selfState.powerups]);

  return (
    <div className="min-h-screen bg-[#080d18] text-slate-100 flex flex-col">
      {/* Compact Sticky Match HUD */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#0d1424]/95 backdrop-blur-md px-3 sm:px-5 py-2">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <span className="font-display font-bold text-amber-300 whitespace-nowrap">
              Turn {battle.turn}
            </span>
            <span
              className={`px-2 py-0.5 rounded-md font-bold text-[11px] whitespace-nowrap ${
                isMyTurn
                  ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-200'
                  : 'bg-rose-500/20 border border-rose-500/40 text-rose-200'
              }`}
            >
              {desyncInfo
                ? 'Out of Sync'
                : effectiveWinner
                ? 'Duel Complete'
                : disconnectState.timedOut
                ? 'Rival Disconnected'
                : isMyTurn
                ? 'Your Turn'
                : `${rivalState.name}'s Turn`}
            </span>
            {!duelHalted && (
              <span
                className={`inline-flex items-center gap-1 font-mono font-bold tabular-nums whitespace-nowrap ${
                  timerUrgent ? 'text-rose-400 animate-pulse' : 'text-slate-200'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                {Math.ceil(turnRemaining)}s
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isAiPractice && !peerConnected && !duelHalted && (
              <span className="inline-flex items-center gap-1 text-[11px] text-rose-400 font-semibold mr-1 tabular-nums">
                <WifiOff className="w-3.5 h-3.5" />
                <span>
                  Offline · {Math.ceil(disconnectState.remainingSeconds)}s
                </span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setLogOpen((o) => !o)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 hover:border-slate-500 bg-slate-900 text-[11px] font-semibold text-slate-200 whitespace-nowrap"
            >
              <ScrollText className="w-3.5 h-3.5 text-amber-300" />
              <span className="hidden sm:inline">Log</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmExitOpen(true)}
              className="p-1.5 rounded-lg border border-slate-700 hover:border-rose-500/60 text-slate-400 hover:text-rose-300"
              aria-label="Leave Duel"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-2.5 sm:px-5 py-3 sm:py-4 space-y-3">
        {/* RIVAL HERO BAR (TOP) */}
        <section className="rounded-xl border border-rose-500/35 bg-[#121826] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center justify-between sm:justify-start gap-3 min-w-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-display text-sm sm:text-base font-bold text-rose-200 truncate">
                  {rivalState.name}
                </span>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                  Lv {rivalState.level}
                </span>
                {battle.firstPlayer === rivalSide && (
                  <span className="text-[10px] font-bold text-amber-300 uppercase">1st</span>
                )}
              </div>
              <div className="text-[11px] text-slate-400 font-mono tabular-nums flex flex-wrap gap-x-3">
                <span>Reserve {rivalState.reserveDeck.length}</span>
                <span>Zone 1 Cooling {rivalState.deck.length}</span>
                <span>Wait {rivalState.hand.length}/{PVP_WAIT_ZONE_CAP}</span>
                <span>Powerups {rivalState.powerups.filter((p) => !p.used).length}</span>
              </div>
            </div>
          </div>

          <div className="w-full sm:w-64 space-y-1 relative">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="inline-flex items-center gap-1 text-rose-300 font-bold">
                <Heart className="w-3.5 h-3.5 fill-rose-500/30" />
                {rivalState.currentHp.toLocaleString()} / {rivalState.maxHp.toLocaleString()}
              </span>
              <span className="text-slate-400">{rivalHpPct}%</span>
            </div>
            <div className="h-2.5 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-rose-600 to-rose-400 transition-all duration-300"
                style={{ width: `${rivalHpPct}%` }}
              />
            </div>
            {rivalHeroEvents.length > 0 && (
              <div
                key={`rival-hero-${animKey}`}
                className="animate-float-up pointer-events-none absolute -top-2 right-1 font-mono text-xs font-extrabold text-rose-300 drop-shadow"
              >
                {rivalHeroEvents.map((e) => e.label).join(' ')}
              </div>
            )}
          </div>
        </section>

        {/* ZONE 3 — FIXED 5-SLOT POSITIONAL BATTLE ARENA */}
        <section className="rounded-xl border border-slate-800 bg-[radial-gradient(ellipse_at_center,_rgba(30,41,59,0.55),_rgba(9,13,24,0.98))] p-2.5 sm:p-4 space-y-3">
          {/* Rival 5 Fixed Positional Slots */}
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-300/80 mb-1.5 flex items-center justify-between">
              <span>Rival Arena · Fixed Slots 1–5</span>
              <span className="font-mono text-slate-500">No compaction on death</span>
            </div>
            <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5">
              {Array.from({ length: PVP_ARENA_SLOTS }, (_, slotIdx) => {
                const unit = rivalState.battlefield[slotIdx];
                return (
                  <div
                    key={`rival-slot-${slotIdx}`}
                    className="min-h-[124px] sm:min-h-[172px] rounded-lg border border-slate-800/90 bg-slate-950/60 p-1 flex flex-col items-center justify-center relative"
                  >
                    <span className="absolute top-1 left-1.5 text-[9px] font-mono text-slate-600 pointer-events-none">
                      {slotIdx + 1}
                    </span>
                    {unit ? (
                      <div className="w-full">
                        <BattleUnitTile
                          unit={unit}
                          side="enemy"
                          slotIndex={slotIdx}
                          events={lastEvents}
                          animKey={animKey}
                          onInspect={(u) => setInspectUnitId(u.instanceId)}
                          onInspectStatus={(info) => setInspectStatus(info)}
                        />
                      </div>
                    ) : (
                      <span className="text-[10px] font-mono text-slate-700">Empty</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Lane Divider */}
          <div className="flex items-center gap-2 text-[10px] font-mono text-slate-500">
            <div className="h-px flex-1 bg-slate-800" />
            <span>FRONT LINE · OPPOSING LANES 1–5</span>
            <div className="h-px flex-1 bg-slate-800" />
          </div>

          {/* Local Player 5 Fixed Positional Slots */}
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300/80 mb-1.5 flex items-center justify-between">
              <span>Your Arena · Fixed Slots 1–5</span>
              <span className="text-amber-200/90">
                {armedPowerup?.effect === 'ally_shield'
                  ? 'Tap a living ally for +220 Shield'
                  : selectedHandId
                  ? 'Tap a glowing empty slot to deploy'
                  : isMyTurn
                  ? `Deploy up to ${maxDeploysThisTurn} card${maxDeploysThisTurn > 1 ? 's' : ''}`
                  : 'Awaiting Rival action...'}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5">
              {Array.from({ length: PVP_ARENA_SLOTS }, (_, slotIdx) => {
                const unit = selfState.battlefield[slotIdx];
                const stagedCmd = stagedBySlot.get(slotIdx);
                const stagedUnit = stagedCmd
                  ? selfState.hand.find((h) => h.instanceId === stagedCmd.instanceId)
                  : null;
                const stagedDef = stagedUnit ? getCard(stagedUnit.definitionId) : null;

                const isShieldTargetable =
                  isMyTurn && armedPowerup?.effect === 'ally_shield' && unit !== null && unit.currentHp > 0;
                const isDeployTargetable = isMyTurn && selectedHandId !== null && unit === null;
                const isShieldTargeted =
                  stagedPowerup?.targetInstanceId !== undefined &&
                  unit?.instanceId === stagedPowerup.targetInstanceId;

                return (
                  <div
                    key={`self-slot-${slotIdx}`}
                    onClick={() => {
                      if (isShieldTargetable || (!unit && (isDeployTargetable || stagedCmd))) {
                        handleSelectArenaSlot(slotIdx);
                      }
                    }}
                    className={`min-h-[124px] sm:min-h-[172px] rounded-lg border p-1 flex flex-col items-center justify-center relative transition-all ${
                      isShieldTargetable
                        ? 'border-sky-400 bg-sky-500/15 ring-2 ring-sky-400/60 cursor-pointer'
                        : isShieldTargeted
                        ? 'border-sky-400 bg-sky-950/35 ring-1 ring-sky-400/70'
                        : isDeployTargetable
                        ? 'border-amber-400 bg-amber-500/15 ring-2 ring-amber-400/50 cursor-pointer hover:bg-amber-500/25'
                        : stagedCmd
                        ? 'border-emerald-400/75 bg-emerald-950/30 cursor-pointer'
                        : 'border-slate-800/90 bg-slate-950/60'
                    }`}
                  >
                    <span className="absolute top-1 left-1.5 text-[9px] font-mono text-slate-500 pointer-events-none">
                      {slotIdx + 1}
                    </span>

                    {unit ? (
                      <div className="w-full relative">
                        <BattleUnitTile
                          unit={unit}
                          side="player"
                          slotIndex={slotIdx}
                          events={lastEvents}
                          animKey={animKey}
                          onInspect={(u) => {
                            if (isShieldTargetable) {
                              handleSelectArenaSlot(slotIdx);
                            } else {
                              setInspectUnitId(u.instanceId);
                            }
                          }}
                          onInspectStatus={(info) => setInspectStatus(info)}
                        />
                        {isShieldTargeted && (
                          <div className="absolute inset-x-1 bottom-1 rounded bg-sky-500/90 text-slate-950 text-[9px] font-extrabold text-center py-0.5 pointer-events-none">
                            +220 SHIELD
                          </div>
                        )}
                      </div>
                    ) : stagedDef && stagedUnit ? (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-1 p-1 text-center">
                        <img
                          src={cardImageUrl(stagedDef.id)}
                          alt={stagedDef.name}
                          className="pixelated w-11 h-14 sm:w-14 sm:h-18 object-cover rounded border border-emerald-400/70"
                        />
                        <div className="text-[10px] font-bold text-emerald-200 truncate w-full">
                          {stagedDef.name}
                        </div>
                        <div className="text-[9px] font-mono text-emerald-300/90">
                          STAGED · tap to clear
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!isDeployTargetable}
                        onClick={() => handleSelectArenaSlot(slotIdx)}
                        className="w-full h-full flex flex-col items-center justify-center text-[10px] font-mono text-slate-600 disabled:cursor-default"
                      >
                        {isDeployTargetable ? (
                          <span className="text-amber-300 font-bold">+ Slot {slotIdx + 1}</span>
                        ) : (
                          <span>Empty</span>
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* LOCAL PLAYER HERO BAR + TURN ACTIONS */}
        <section className="rounded-xl border border-emerald-500/35 bg-[#121826] p-3 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-display text-sm sm:text-base font-bold text-emerald-200 truncate">
                    {selfState.name} (You)
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    Lv {selfState.level}
                  </span>
                  {battle.firstPlayer === localSide && (
                    <span className="text-[10px] font-bold text-amber-300 uppercase">1st</span>
                  )}
                </div>
                <div className="w-full sm:w-64 mt-1 relative">
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums mb-0.5">
                    <span className="inline-flex items-center gap-1 text-emerald-300 font-bold">
                      <Heart className="w-3.5 h-3.5 fill-emerald-500/30" />
                      {selfState.currentHp.toLocaleString()} / {selfState.maxHp.toLocaleString()}
                    </span>
                    <span className="text-slate-400">{selfHpPct}%</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-300"
                      style={{ width: `${selfHpPct}%` }}
                    />
                  </div>
                  {selfHeroEvents.length > 0 && (
                    <div
                      key={`self-hero-${animKey}`}
                      className="animate-float-up pointer-events-none absolute -top-3 right-1 font-mono text-xs font-extrabold text-amber-300 drop-shadow"
                    >
                      {selfHeroEvents.map((e) => e.label).join(' ')}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Confirm / Clear Turn Controls */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {(stagedDeployments.length > 0 || stagedPowerup || armedPowerup) && isMyTurn && (
                <button
                  type="button"
                  onClick={() => {
                    setStagedDeployments([]);
                    setStagedPowerup(null);
                    setArmedPowerup(null);
                    setSelectedHandId(null);
                  }}
                  className="px-3 py-2 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-300 whitespace-nowrap"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                disabled={!isMyTurn}
                onClick={() => handleConfirmTurn(false)}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-xs sm:text-sm transition-colors whitespace-nowrap"
              >
                <Swords className="w-4 h-4" />
                {!isMyTurn
                  ? `Waiting for ${rivalState.name}...`
                  : stagedDeployments.length > 0 || stagedPowerupLabel
                  ? `Confirm Turn (${[
                      stagedDeployments.length > 0 ? `Deploy ${stagedDeployments.length}` : null,
                      stagedPowerupLabel,
                    ]
                      .filter(Boolean)
                      .join(' + ')})`
                  : 'End Turn & Attack'}
              </button>
            </div>
          </div>

          {/* TACTICAL POWERUPS DOCK */}
          {selfState.powerups.length > 0 && (
            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300/90 mr-1">
                Powerups (max 1/turn):
              </span>
              {selfState.powerups.map((owned) => {
                const def = PVP_POWERUP_BY_ID[owned.powerupId];
                if (!def) return null;
                const isStaged = stagedPowerup?.powerupInstanceId === owned.instanceId;
                const isArmed = armedPowerup?.instanceId === owned.instanceId;
                const canUse =
                  isMyTurn &&
                  !owned.used &&
                  (def.effectType !== 'cd_reduce' || selfState.deck.some((u) => u.currentCD > 0)) &&
                  (def.effectType !== 'unit_shield' ||
                    selfState.battlefield.some((u) => u !== null && u.currentHp > 0));
                return (
                  <button
                    key={owned.instanceId}
                    type="button"
                    disabled={!canUse && !isStaged && !isArmed}
                    onClick={() => handleTogglePowerup(owned.instanceId, owned.powerupId)}
                    title={def.description}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
                      owned.used
                        ? 'border border-slate-800 bg-slate-950/50 text-slate-600 line-through'
                        : isStaged
                        ? 'bg-emerald-500 text-slate-950'
                        : isArmed
                        ? 'bg-sky-500 text-slate-950 animate-pulse'
                        : 'border border-amber-500/45 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-40 text-amber-200'
                    }`}
                  >
                    {def.effectType === 'cd_reduce' ? (
                      <Zap className="w-3.5 h-3.5" />
                    ) : def.effectType === 'unit_shield' ? (
                      <Shield className="w-3.5 h-3.5" />
                    ) : def.effectType === 'extra_deploy' ? (
                      <Swords className="w-3.5 h-3.5" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    {def.name}
                    {isStaged && ' ✓'}
                    {isArmed && ' (Pick target)'}
                  </button>
                );
              })}
            </div>
          )}

          {/* ZONE 2 (WAIT ZONE) + ZONE 1 (ACTIVE DRAW QUEUE) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-2 border-t border-slate-800/80">
            {/* Zone 2 — Wait Zone (max 5 ready cards) */}
            <div className="lg:col-span-7 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold uppercase tracking-wider text-emerald-300">
                  Zone 2 · Wait Zone ({selfState.hand.length}/{PVP_WAIT_ZONE_CAP} Ready)
                </span>
                <span className="text-slate-400">Tap a card, then tap Arena Slot 1–5</span>
              </div>
              {selfState.hand.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-800 bg-slate-950/50 py-4 text-center text-xs text-slate-500">
                  No ready cards in Wait Zone.
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {selfState.hand.map((unit) => {
                    const def = getCard(unit.definitionId);
                    const isSelected = selectedHandId === unit.instanceId;
                    const stagedSlot = stagedByCard.get(unit.instanceId);
                    return (
                      <div
                        key={unit.instanceId}
                        className={`relative rounded-lg border p-1.5 flex items-center gap-2 transition-all min-w-[140px] max-w-[195px] flex-1 ${
                          isSelected
                            ? 'border-amber-400 bg-amber-500/20 ring-2 ring-amber-400/50'
                            : stagedSlot !== undefined
                            ? 'border-emerald-400 bg-emerald-950/35'
                            : 'border-slate-800 hover:border-slate-600 bg-slate-950/85'
                        }`}
                      >
                        <button
                          type="button"
                          disabled={!isMyTurn}
                          onClick={() => handleSelectHandCard(unit.instanceId)}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left disabled:opacity-75"
                        >
                          <img
                            src={cardImageUrl(def.id)}
                            alt={def.name}
                            className="pixelated w-9 h-12 object-cover rounded shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-100 truncate">
                              {def.name}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                              ATK {unit.baseAtk} · HP {unit.maxHp}
                            </div>
                            <div className="text-[10px] font-bold">
                              {stagedSlot !== undefined ? (
                                <span className="text-emerald-300">→ Slot {stagedSlot + 1}</span>
                              ) : isSelected ? (
                                <span className="text-amber-300">Pick Arena slot</span>
                              ) : (
                                <span className="text-emerald-400/90">READY (CD 0)</span>
                              )}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectUnitId(unit.instanceId)}
                          className="p-1 rounded text-slate-500 hover:text-slate-200 shrink-0"
                          aria-label={`Inspect ${def.name}`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Zone 1 — Active Draw Queue (Deck CDs + Reserve) */}
            <div className="lg:col-span-5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold uppercase tracking-wider text-sky-300">
                  Zone 1 · Draw Queue ({selfState.deck.length})
                </span>
                <span className="font-mono text-slate-400 tabular-nums">
                  Reserve: {selfState.reserveDeck.length}
                </span>
              </div>
              {selfState.deck.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-800 bg-slate-950/50 py-4 text-center text-xs text-slate-500">
                  {selfState.reserveDeck.length > 0
                    ? 'Next card enters queue on turn change.'
                    : 'Deck exhausted (Fatigue starts Turn 12).'}
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {selfState.deck.map((unit) => {
                    const def = getCard(unit.definitionId);
                    const isSparkTargetable =
                      isMyTurn && armedPowerup?.effect === 'haste_queue' && unit.currentCD > 0;
                    const isSparkTargeted = stagedPowerup?.targetInstanceId === unit.instanceId;
                    return (
                      <button
                        key={unit.instanceId}
                        type="button"
                        onClick={() => handleSelectCoolingCard(unit)}
                        className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left transition-all ${
                          isSparkTargetable
                            ? 'border-amber-400 bg-amber-500/20 ring-2 ring-amber-400/50'
                            : isSparkTargeted
                            ? 'border-amber-400 bg-amber-950/40'
                            : 'border-slate-800 hover:border-slate-600 bg-slate-950/80'
                        }`}
                      >
                        <img
                          src={cardImageUrl(def.id)}
                          alt={def.name}
                          className="pixelated w-7 h-9 object-cover rounded shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-slate-200 max-w-[92px] truncate">
                            {def.name}
                          </div>
                          <div className="text-[10px] font-mono font-bold tabular-nums">
                            {unit.currentCD === 0 ? (
                              <span className="text-amber-300">CD 0 (Wait Full)</span>
                            ) : isSparkTargeted ? (
                              <span className="text-amber-300">
                                CD {unit.currentCD} → {Math.max(0, unit.currentCD - 2)}
                              </span>
                            ) : (
                              <span className="text-sky-300">CD {unit.currentCD}</span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Collapsible Combat Log */}
        {logOpen && (
          <section className="rounded-xl border border-slate-800 bg-[#0d1322] p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Duel Combat Log ({battle.log.length} entries)
              </h3>
              <button
                type="button"
                onClick={() => setLogOpen(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-48 overflow-y-auto space-y-1 font-mono text-[11px] pr-1">
              {[...battle.log].reverse().map((entry, idx) => (
                <div
                  key={`${entry.turn}-${idx}`}
                  className={
                    entry.actor === 'system'
                      ? 'text-amber-300/90'
                      : entry.actor === localSide
                      ? 'text-emerald-300'
                      : 'text-rose-300'
                  }
                >
                  <span className="text-slate-500 mr-1.5">[T{entry.turn}]</span>
                  {entry.message}
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Live Unit Inspection Modal */}
      {inspectUnit && (
        <CardInspectModal
          card={getCard(inspectUnit.definitionId)}
          level={inspectUnit.level}
          unit={inspectUnit}
          allies={inspectUnitAllies}
          onClose={() => setInspectUnitId(null)}
        />
      )}

      {/* Status Tooltip Modal */}
      {inspectStatus && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setInspectStatus(null)}
        >
          <div
            className="w-full max-w-xs rounded-xl border border-slate-700 bg-[#101624] p-4 shadow-2xl space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-display font-bold text-amber-300 capitalize">
                {inspectStatus.key} ({inspectStatus.turns}T)
              </span>
              <button
                type="button"
                onClick={() => setInspectStatus(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {describeStatus(inspectStatus.key)}
            </p>
          </div>
        </div>
      )}

      {/* Confirm Exit Modal */}
      {confirmExitOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-700 bg-[#101624] p-5 shadow-2xl space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-100">Exit Friend Duel?</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Leaving returns you to the Main Menu. Your Solo Campaign save is untouched.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmExitOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-700 text-xs font-medium text-slate-300"
              >
                Stay
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmExitOpen(false);
                  onExitToMenu();
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              >
                Exit to Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Match Out of Sync Blocking Modal */}
      {desyncInfo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Match out of sync"
        >
          <div className="w-full max-w-sm rounded-xl border border-rose-500/55 bg-[#101624] p-5 shadow-2xl text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-xl border border-rose-500/50 bg-rose-950/40 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6 text-rose-400" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-xl font-bold text-rose-300">Match out of sync</h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                Battle state hashes diverged after Turn {desyncInfo.turn}. The duel has been stopped
                to prevent an unfair outcome.
              </p>
              <p className="text-[11px] font-mono text-slate-500">
                Local {desyncInfo.localHash.slice(0, 8)} ≠ Rival {desyncInfo.remoteHash.slice(0, 8)}
              </p>
            </div>
            <button
              type="button"
              onClick={onExitToMenu}
              className="w-full px-4 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold transition-colors"
            >
              Leave
            </button>
          </div>
        </div>
      )}

      {/* 60-Second Rival Disconnect Modal */}
      {!desyncInfo && disconnectState.timedOut && !effectiveWinner && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Rival disconnected"
        >
          <div className="w-full max-w-sm rounded-xl border border-amber-500/50 bg-[#101624] p-5 shadow-2xl text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-xl border border-amber-500/45 bg-amber-950/30 flex items-center justify-center">
              <WifiOff className="w-6 h-6 text-amber-300" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-xl font-bold text-amber-200">Rival Disconnected</h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                {rivalState.name} has been disconnected for {PVP_DISCONNECT_TIMEOUT_SECONDS} seconds.
                The duel has ended.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setClaimedDisconnectWin(true)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition-colors whitespace-nowrap"
              >
                <Trophy className="w-4 h-4" />
                Claim win
              </button>
              <button
                type="button"
                onClick={onExitToMenu}
                className="flex-1 px-4 py-2.5 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-200 font-semibold text-sm transition-colors whitespace-nowrap"
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Post-Duel Victory / Defeat MVP Summary Modal */}
      {!desyncInfo && effectiveWinner && battleSummary && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="PvP Duel Result"
        >
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-xl border border-slate-700 bg-[#101624] p-5 sm:p-6 shadow-2xl text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-xl border border-amber-500/40 bg-slate-950 flex items-center justify-center">
              {effectiveWinner === localSide ? (
                <Trophy className="w-7 h-7 text-amber-400" />
              ) : (
                <Skull className="w-7 h-7 text-rose-400" />
              )}
            </div>

            <div>
              <h2
                className={`font-display text-3xl font-bold ${
                  effectiveWinner === localSide ? 'text-amber-300' : 'text-rose-400'
                }`}
              >
                {effectiveWinner === localSide ? 'Duel Victory!' : 'Duel Defeat'}
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-slate-400">
                {claimedDisconnectWin
                  ? `${rivalState.name} disconnected for ${PVP_DISCONNECT_TIMEOUT_SECONDS}s · Victory claimed on Turn ${battle.turn}`
                  : `${selfState.name} vs ${rivalState.name} · Concluded on Turn ${battle.turn}`}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Friend Duel awards 0 permanent Gold, XP, or cards — Solo Campaign save untouched.
              </p>
            </div>

            {/* MVP Summary */}
            <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3.5 text-left space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-200">Battle Summary</span>
                <div className="inline-flex rounded-md border border-slate-800 overflow-hidden text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSummaryTab('self')}
                    className={`px-2.5 py-1 font-medium transition-colors ${
                      summaryTab === 'self'
                        ? 'bg-emerald-600/30 text-emerald-200'
                        : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Your Cards
                  </button>
                  <button
                    type="button"
                    onClick={() => setSummaryTab('rival')}
                    className={`px-2.5 py-1 font-medium transition-colors ${
                      summaryTab === 'rival'
                        ? 'bg-rose-600/30 text-rose-200'
                        : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Rival Cards
                  </button>
                </div>
              </div>

              {(() => {
                const showingCanonicalPlayer =
                  (summaryTab === 'self' && localSide === 'player') ||
                  (summaryTab === 'rival' && localSide === 'enemy');
                const rows = showingCanonicalPlayer
                  ? battleSummary.playerCards
                  : battleSummary.enemyCards;
                const top = showingCanonicalPlayer
                  ? battleSummary.topPlayerCard
                  : battleSummary.topEnemyCard;
                const totalDmg = showingCanonicalPlayer
                  ? battleSummary.totalPlayerDamage
                  : battleSummary.totalEnemyDamage;
                const totalHeal = showingCanonicalPlayer
                  ? battleSummary.totalPlayerHealing
                  : battleSummary.totalEnemyHealing;

                if (rows.length === 0) {
                  return (
                    <div className="text-xs text-slate-500 italic py-2 text-center">
                      No direct card damage or healing recorded.
                    </div>
                  );
                }

                return (
                  <>
                    {top && (
                      <div className="flex items-center gap-2.5 rounded-lg border border-amber-500/40 bg-amber-950/20 p-2">
                        <img
                          src={cardImageUrl(top.definitionId)}
                          alt={getCard(top.definitionId).name}
                          className="pixelated w-8 h-11 object-cover rounded-sm shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                            Top Card (MVP)
                          </div>
                          <div className="text-xs font-semibold text-slate-100 truncate">
                            {getCard(top.definitionId).name}
                          </div>
                        </div>
                        <div className="text-right font-mono text-[11px] tabular-nums shrink-0">
                          <div className="text-rose-300">{top.damageDealt.toLocaleString()} DMG</div>
                          {top.healingDone > 0 && (
                            <div className="text-emerald-300">
                              {top.healingDone.toLocaleString()} HEAL
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                      {rows.map((row) => {
                        const def = getCard(row.definitionId);
                        return (
                          <div
                            key={row.instanceId}
                            className="flex items-center justify-between gap-2 text-xs tabular-nums"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <img
                                src={cardImageUrl(row.definitionId)}
                                alt={def.name}
                                className="pixelated w-6 h-8 object-cover rounded-sm shrink-0"
                              />
                              <span className="text-slate-200 truncate">{def.name}</span>
                            </div>
                            <div className="flex items-center gap-2.5 font-mono text-[11px] shrink-0">
                              <span className="text-rose-300">
                                {row.damageDealt.toLocaleString()} DMG
                              </span>
                              <span className="text-emerald-300">
                                {row.healingDone.toLocaleString()} HEAL
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
                      <span>Total</span>
                      <span className="flex items-center gap-2.5">
                        <span className="text-rose-300">{totalDmg.toLocaleString()} DMG</span>
                        <span className="text-emerald-300">{totalHeal.toLocaleString()} HEAL</span>
                      </span>
                    </div>
                  </>
                );
              })()}
            </div>

            {!isAiPractice && rivalWantsRematch && !localWantsRematch && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/25 px-3 py-2 text-xs text-emerald-200">
                {rivalState.name} wants a Rematch!
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                disabled={localWantsRematch && !isAiPractice}
                onClick={onRequestRematch}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-emerald-600/30 disabled:text-emerald-200 text-slate-950 font-bold text-sm transition-colors whitespace-nowrap"
              >
                {localWantsRematch && !isAiPractice ? (
                  <>
                    <Check className="w-4 h-4" />
                    Waiting for {rivalState.name}...
                  </>
                ) : (
                  <>
                    <RotateCcw className="w-4 h-4" />
                    {isAiPractice ? 'Rematch (Lobby)' : 'Rematch (Wait Lounge)'}
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onExitToMenu}
                className="flex-1 px-4 py-2.5 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-200 font-semibold text-sm transition-colors whitespace-nowrap"
              >
                Exit to Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {rivalLegendaryDeploy && (
        <PvpLegendaryAlertOverlay
          key={rivalLegendaryDeploy.id}
          opponentName={rivalLegendaryDeploy.opponentName}
          eyebrow="★ LEGENDARY DEPLOYED ★"
          message={`${rivalLegendaryDeploy.opponentName} got a 5★!`}
          onDone={() => setRivalLegendaryDeploy(null)}
        />
      )}
    </div>
  );
}
