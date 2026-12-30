import { useCallback, useEffect, useRef, useState } from 'react';
import { Menu, Music, Settings, Swords, VolumeX, X } from 'lucide-react';
import { CAMPAIGN_STAGES, getCampaignStage } from './data/campaignStages';
import { getCard } from './data';
import { HubScreen, type ScreenId } from './screens/HubScreen';
import { DeckBuilderScreen } from './screens/DeckBuilderScreen';
import { CampaignScreen } from './screens/CampaignScreen';
import { CardForgeScreen } from './screens/CardForgeScreen';
import { SummonScreen } from './screens/SummonScreen';
import { CollectionScreen } from './screens/CollectionScreen';
import { BattleScreen } from './screens/BattleScreen';
import { PvpLobbyScreen } from './screens/PvpLobbyScreen';
import { PvpLockInScreen } from './screens/PvpLockInScreen';
import {
  PvpBattleScreen,
  type IncomingPvpAckEnvelope,
  type IncomingPvpTurnEnvelope,
} from './screens/PvpBattleScreen';
import { SettingsModal } from './components/SettingsModal';
import { MatchupPreviewModal } from './components/MatchupPreviewModal';
import { ThiefEncounterModal } from './components/ThiefEncounterModal';
import { WelcomeScreen } from './components/WelcomeScreen';
import { PvpBlitzTopBar } from './components/PvpBlitzTopBar';
import { PvpLegendaryAlertOverlay } from './components/PvpLegendaryAlertOverlay';
import type { ThiefEncounter } from './engine/thiefHunt';
import { validatePvpLoadout, type PvpPlayerConfig } from './engine/pvpEngine';
import type { PvpTurnAckPacket, PvpTurnActionPacket } from './engine/pvpSync';
import { buildAiBlitzLoadout } from './engine/pvpAi';
import type { CampaignStage } from './types/game';
import { useGameStore } from './store/useGameStore';
import {
  buildPvpPlayerConfigFromBlitz,
  usePvpBlitzStore,
} from './store/usePvpBlitzStore';
import { ActiveStoreContext, getActiveGameState } from './store/activeStore';
import {
  checkPvpVersionCompatibility,
  clearPvpCodeFromUrl,
  DEFAULT_PVP_LOBBY_CONFIG,
  generateRoomCode,
  getPvpCodeFromUrl,
  normalizeRoomCode,
  PVP_GAME_VERSION,
  PvpRoomTransport,
  type PvpLobbyConfig,
  type PvpMessage,
  type PvpRole,
} from './utils/pvpTransport';
import { bgMusic } from './utils/bgMusic';
import { playSfx, setGlobalSfxVolume } from './utils/sfx';

type PvpPhase = 'off' | 'lobby' | 'prep' | 'lockin' | 'duel';

const NAV_ITEMS: Array<{ id: Exclude<ScreenId, 'battle' | 'collection'>; label: string }> = [
  { id: 'hub', label: 'Hub' },
  { id: 'campaign', label: 'Campaign' },
  { id: 'deck', label: 'War Deck' },
  { id: 'forge', label: 'Card Forge' },
  { id: 'summon', label: 'Summon' },
];

export default function App() {
  const soloHeroName = useGameStore((s) => s.hero.name);
  const musicEnabled = useGameStore((s) => s.musicEnabled);
  const musicVolume = useGameStore((s) => s.musicVolume);
  const sfxEnabled = useGameStore((s) => s.sfxEnabled);
  const sfxVolume = useGameStore((s) => s.sfxVolume);
  const setMusicEnabled = useGameStore((s) => s.setMusicEnabled);

  // Solo / Shared screen state
  const [showWelcome, setShowWelcome] = useState(true);
  const [screen, setScreen] = useState<ScreenId>('hub');
  const [activeStageNumber, setActiveStageNumber] = useState<number>(1);
  const [previewStageNumber, setPreviewStageNumber] = useState<number | null>(null);
  const [pendingThief, setPendingThief] = useState<ThiefEncounter | null>(null);
  const [activeThief, setActiveThief] = useState<ThiefEncounter | null>(null);
  const [thiefBattleResolved, setThiefBattleResolved] = useState(false);
  const [pendingNavTarget, setPendingNavTarget] = useState<ScreenId | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Deep-link ?pvp=<CODE> detection on startup
  const [deepLinkCode, setDeepLinkCode] = useState<string | null>(() => getPvpCodeFromUrl());
  const [deepLinkNameInput, setDeepLinkNameInput] = useState<string>(() => soloHeroName);

  // Friend PvP (P2P) session state
  const [pvpPhase, setPvpPhase] = useState<PvpPhase>('off');
  const [pvpDisplayName, setPvpDisplayName] = useState<string>(() => soloHeroName);
  const [pvpRoomCode, setPvpRoomCode] = useState<string | null>(null);
  const [pvpRole, setPvpRole] = useState<PvpRole | null>(null);
  const [isAiPractice, setIsAiPractice] = useState(false);
  const [peerConnected, setPeerConnected] = useState(false);
  const [rivalName, setRivalName] = useState<string | null>(null);
  const [lobbyConfig, setLobbyConfig] = useState<PvpLobbyConfig>(DEFAULT_PVP_LOBBY_CONFIG);
  const [hostReady, setHostReady] = useState(false);
  const [guestReady, setGuestReady] = useState(false);
  const [countdownValue, setCountdownValue] = useState<number | 'GO' | null>(null);
  const [pvpError, setPvpError] = useState<string | null>(null);
  const [matchSeed, setMatchSeed] = useState<number>(1);

  // Stage 1 Prep & Stage 2 Lock-In sync state
  const [phaseRemainingSeconds, setPhaseRemainingSeconds] = useState<number>(300);
  const [localReadyEarly, setLocalReadyEarly] = useState(false);
  const [rivalReadyEarly, setRivalReadyEarly] = useState(false);
  const [rivalHeroLevel, setRivalHeroLevel] = useState(1);
  const [localLocked, setLocalLocked] = useState(false);
  const [rivalLocked, setRivalLocked] = useState(false);
  const [hostLoadout, setHostLoadout] = useState<PvpPlayerConfig | null>(null);
  const [guestLoadout, setGuestLoadout] = useState<PvpPlayerConfig | null>(null);
  const [lockInError, setLockInError] = useState<string | null>(null);

  // Stage 3 Duel sync state
  const [incomingTurnAction, setIncomingTurnAction] = useState<IncomingPvpTurnEnvelope | null>(null);
  const [incomingTurnAck, setIncomingTurnAck] = useState<IncomingPvpAckEnvelope | null>(null);
  const [localWantsRematch, setLocalWantsRematch] = useState(false);
  const [rivalWantsRematch, setRivalWantsRematch] = useState(false);
  const [rivalLegendaryAlert, setRivalLegendaryAlert] = useState<{
    id: number;
    opponentName: string;
  } | null>(null);

  const blitzHeroLevel = usePvpBlitzStore((s) => s.hero.level);
  const blitzOwnedCards = usePvpBlitzStore((s) => s.hero.ownedCards);

  const transportRef = useRef<PvpRoomTransport | null>(null);
  const phaseDeadlineRef = useRef<number>(0);
  const countdownTimersRef = useRef<number[]>([]);
  const launchTriggeredRef = useRef(false);
  const lockInTriggeredRef = useRef(false);
  const packetArrivalIdRef = useRef(0);
  const seenBlitzFiveStarIdsRef = useRef<Set<string>>(new Set());
  const legendaryAlertIdRef = useRef(0);

  // Keep latest values in refs for P2P message callbacks
  const stateRef = useRef({
    pvpPhase,
    pvpRole,
    pvpDisplayName,
    lobbyConfig,
    hostReady,
    guestReady,
    isAiPractice,
    matchSeed,
    localLocked,
    blitzHeroLevel,
    localReadyEarly,
  });
  stateRef.current = {
    pvpPhase,
    pvpRole,
    pvpDisplayName,
    lobbyConfig,
    hostReady,
    guestReady,
    isAiPractice,
    matchSeed,
    localLocked,
    blitzHeroLevel,
    localReadyEarly,
  };

  const activeMode = pvpPhase === 'prep' ? 'pvp_blitz' : 'solo';

  // Audio sync
  useEffect(() => {
    const isIntro = showWelcome && pvpPhase === 'off' && !deepLinkCode;
    bgMusic.sync({
      mode: isIntro ? 'intro' : 'gameplay',
      enabled: musicEnabled,
      volume: musicVolume,
    });
  }, [showWelcome, pvpPhase, deepLinkCode, musicEnabled, musicVolume]);

  useEffect(() => {
    setGlobalSfxVolume(sfxVolume);
  }, [sfxVolume]);

  // Listen for invite link changes (hashchange / popstate) when not already in a match
  useEffect(() => {
    const syncUrlCode = () => {
      if (stateRef.current.pvpPhase !== 'off' && stateRef.current.pvpPhase !== 'lobby') return;
      const detected = getPvpCodeFromUrl();
      if (detected) {
        setDeepLinkCode(detected);
      }
    };
    window.addEventListener('hashchange', syncUrlCode);
    window.addEventListener('popstate', syncUrlCode);
    return () => {
      window.removeEventListener('hashchange', syncUrlCode);
      window.removeEventListener('popstate', syncUrlCode);
    };
  }, []);

  // Live P2P-only name update (never modifies Solo Campaign useGameStore)
  const handleUpdatePvpName = useCallback(
    (nextName: string) => {
      setPvpDisplayName(nextName);
      const effectiveName = nextName.trim() || soloHeroName;
      stateRef.current.pvpDisplayName = effectiveName;

      if (stateRef.current.pvpPhase === 'prep' || stateRef.current.pvpPhase === 'lockin') {
        usePvpBlitzStore.getState().setHeroName(effectiveName);
      }
      if (
        !stateRef.current.isAiPractice &&
        stateRef.current.pvpRole &&
        transportRef.current
      ) {
        transportRef.current.send({
          type: 'NAME_UPDATE',
          role: stateRef.current.pvpRole,
          name: effectiveName,
        });
      }
    },
    [soloHeroName]
  );

  const clearCountdownTimers = useCallback(() => {
    for (const t of countdownTimersRef.current) {
      window.clearTimeout(t);
    }
    countdownTimersRef.current = [];
  }, []);

  const closeTransport = useCallback(() => {
    clearCountdownTimers();
    if (transportRef.current) {
      transportRef.current.leave();
      transportRef.current = null;
    }
  }, [clearCountdownTimers]);

  useEffect(() => {
    return () => {
      closeTransport();
    };
  }, [closeTransport]);

  const clearPvEOverlays = useCallback(() => {
    setPreviewStageNumber(null);
    setPendingThief(null);
    setActiveThief(null);
    setThiefBattleResolved(false);
    setPendingNavTarget(null);
    setMobileMenuOpen(false);
  }, []);

  // Begin synchronized 3 -> 2 -> 1 -> GO! countdown and start Stage 1 Blitz Prep
  const startSyncedBlitzLaunch = useCallback(
    (payload: {
      prepSeconds: number;
      campaignTokens: number;
      startingGold: number;
      lockInSeconds: number;
      duelTurnSeconds: number;
      matchSeed: number;
    }) => {
      clearCountdownTimers();
      launchTriggeredRef.current = true;
      lockInTriggeredRef.current = false;

      setLobbyConfig({
        prepSeconds: payload.prepSeconds,
        campaignTokens: payload.campaignTokens,
        startingGold: payload.startingGold,
        lockInSeconds: payload.lockInSeconds,
        duelTurnSeconds: payload.duelTurnSeconds,
      });
      setMatchSeed(payload.matchSeed);
      setLocalReadyEarly(false);
      setRivalReadyEarly(false);
      setRivalHeroLevel(1);
      setLocalLocked(false);
      setRivalLocked(false);
      setHostLoadout(null);
      setGuestLoadout(null);
      setLockInError(null);
      setIncomingTurnAction(null);
      setIncomingTurnAck(null);
      setLocalWantsRematch(false);
      setRivalWantsRematch(false);

      setCountdownValue(3);
      playSfx('click', sfxEnabled);

      const t1 = window.setTimeout(() => {
        setCountdownValue(2);
        playSfx('click', sfxEnabled);
      }, 700);
      const t2 = window.setTimeout(() => {
        setCountdownValue(1);
        playSfx('click', sfxEnabled);
      }, 1400);
      const t3 = window.setTimeout(() => {
        setCountdownValue('GO');
        playSfx('victory', sfxEnabled);
      }, 2100);
      const t4 = window.setTimeout(() => {
        setCountdownValue(null);
        usePvpBlitzStore.getState().initBlitzSession({
          heroName: stateRef.current.pvpDisplayName.trim() || soloHeroName,
          campaignTokens: payload.campaignTokens,
          startingGold: payload.startingGold,
        });
        clearPvEOverlays();
        setScreen('hub');
        phaseDeadlineRef.current = performance.now() + payload.prepSeconds * 1000;
        setPhaseRemainingSeconds(payload.prepSeconds);
        setPvpPhase('prep');
      }, 2650);

      countdownTimersRef.current = [t1, t2, t3, t4];
    },
    [clearCountdownTimers, clearPvEOverlays, sfxEnabled, soloHeroName]
  );

  // Enter Stage 2 War Council Lock-In cleanly
  const enterLockInPhase = useCallback(
    (lockInSeconds: number) => {
      if (lockInTriggeredRef.current) return;
      lockInTriggeredRef.current = true;
      clearPvEOverlays();
      setLocalLocked(false);
      setRivalLocked(false);
      setHostLoadout(null);
      setGuestLoadout(null);
      setLockInError(null);
      phaseDeadlineRef.current = performance.now() + lockInSeconds * 1000;
      setPhaseRemainingSeconds(lockInSeconds);
      setPvpPhase('lockin');
    },
    [clearPvEOverlays]
  );

  // Lock in local War Deck + Powerups and exchange over P2P (or build AI loadout)
  const submitLocalLockIn = useCallback(() => {
    const cur = stateRef.current;
    if (cur.localLocked) return;

    const myLoadout = buildPvpPlayerConfigFromBlitz();
    setLocalLocked(true);

    if (cur.isAiPractice) {
      const aiLoadout = buildAiBlitzLoadout(cur.matchSeed, myLoadout.level);
      setHostLoadout(myLoadout);
      setGuestLoadout(aiLoadout);
      setRivalLocked(true);
      return;
    }

    if (cur.pvpRole === 'host') {
      setHostLoadout(myLoadout);
      transportRef.current?.send({ type: 'LOCK_IN', role: 'host', loadout: myLoadout });
    } else if (cur.pvpRole === 'guest') {
      setGuestLoadout(myLoadout);
      transportRef.current?.send({ type: 'LOCK_IN', role: 'guest', loadout: myLoadout });
    }
  }, []);

  // Return to Wait Lounge on agreed Rematch
  const returnToWaitLounge = useCallback(() => {
    launchTriggeredRef.current = false;
    lockInTriggeredRef.current = false;
    setHostReady(false);
    setGuestReady(false);
    setLocalReadyEarly(false);
    setRivalReadyEarly(false);
    setLocalLocked(false);
    setRivalLocked(false);
    setHostLoadout(null);
    setGuestLoadout(null);
    setLockInError(null);
    setIncomingTurnAction(null);
    setIncomingTurnAck(null);
    setLocalWantsRematch(false);
    setRivalWantsRematch(false);
    setPvpPhase('lobby');
  }, []);

  // Connect to a P2P room as Host or Guest
  const connectToRoom = useCallback(
    (code: string, role: PvpRole, displayName: string) => {
      closeTransport();
      const cleanCode = normalizeRoomCode(code);
      const cleanName = displayName.trim() || soloHeroName;

      launchTriggeredRef.current = false;
      lockInTriggeredRef.current = false;
      stateRef.current = {
        ...stateRef.current,
        pvpPhase: 'lobby',
        pvpRole: role,
        pvpDisplayName: cleanName,
        hostReady: false,
        guestReady: false,
        isAiPractice: false,
      };
      setIsAiPractice(false);
      setPvpDisplayName(cleanName);
      setPvpRoomCode(cleanCode);
      setPvpRole(role);
      setPeerConnected(false);
      setRivalName(null);
      setHostReady(false);
      setGuestReady(false);
      setCountdownValue(null);
      setPvpError(null);
      setLockInError(null);
      setShowWelcome(false);
      setPvpPhase('lobby');

      const rejectVersionMismatch = (reason: string) => {
        closeTransport();
        setPvpRoomCode(null);
        setPvpRole(null);
        setPeerConnected(false);
        setRivalName(null);
        setHostReady(false);
        setGuestReady(false);
        setCountdownValue(null);
        setPvpPhase('lobby');
        setPvpError(reason);
      };

      const transport = new PvpRoomTransport(cleanCode, {
        onPeerJoin: () => {
          setPeerConnected(true);
          setPvpError(null);
          const cur = stateRef.current;
          transport.send({
            type: 'JOIN',
            name: cur.pvpDisplayName.trim() || soloHeroName,
            role,
            gameVersion: PVP_GAME_VERSION,
          });
          if (role === 'host') {
            transport.send({ type: 'LOBBY_CONFIG', config: cur.lobbyConfig });
            transport.send({ type: 'READY_TOGGLE', role: 'host', ready: cur.hostReady });
          } else {
            transport.send({ type: 'READY_TOGGLE', role: 'guest', ready: cur.guestReady });
          }
        },
        onPeerLeave: () => {
          setPeerConnected(false);
          if (stateRef.current.pvpPhase === 'lobby') {
            setHostReady(false);
            setGuestReady(false);
          }
        },
        onError: () => {
          setPvpError('Peer connection hiccup — check network or retry room code.');
        },
        onMessage: (msg: PvpMessage) => {
          const cur = stateRef.current;
          switch (msg.type) {
            case 'JOIN': {
              const versionCheck = checkPvpVersionCompatibility(PVP_GAME_VERSION, msg.gameVersion);
              if (!versionCheck.compatible) {
                transport.send({ type: 'VERSION_MISMATCH', gameVersion: PVP_GAME_VERSION });
                rejectVersionMismatch(versionCheck.reason ?? 'Game version mismatch.');
                return;
              }
              setPeerConnected(true);
              setRivalName(msg.name);
              if (role === 'host' && msg.role === 'guest') {
                transport.send({
                  type: 'JOIN',
                  name: cur.pvpDisplayName.trim() || soloHeroName,
                  role: 'host',
                  gameVersion: PVP_GAME_VERSION,
                });
                transport.send({ type: 'LOBBY_CONFIG', config: cur.lobbyConfig });
                transport.send({ type: 'READY_TOGGLE', role: 'host', ready: cur.hostReady });
              }
              break;
            }
            case 'NAME_UPDATE': {
              const trimmed = msg.name.trim();
              if (trimmed) {
                setRivalName(trimmed);
              }
              break;
            }
            case 'VERSION_MISMATCH': {
              const versionCheck = checkPvpVersionCompatibility(PVP_GAME_VERSION, msg.gameVersion);
              rejectVersionMismatch(
                versionCheck.reason ??
                  `Game version mismatch (yours: v${PVP_GAME_VERSION}, rival: v${msg.gameVersion}).`
              );
              break;
            }
            case 'LOBBY_CONFIG':
              if (role === 'guest') {
                setLobbyConfig(msg.config);
                setHostReady(false);
                setGuestReady(false);
              }
              break;
            case 'READY_TOGGLE':
              if (msg.role === 'host') setHostReady(msg.ready);
              if (msg.role === 'guest') setGuestReady(msg.ready);
              break;
            case 'START_BLITZ': {
              const versionCheck = checkPvpVersionCompatibility(PVP_GAME_VERSION, msg.gameVersion);
              if (!versionCheck.compatible) {
                transport.send({ type: 'VERSION_MISMATCH', gameVersion: PVP_GAME_VERSION });
                rejectVersionMismatch(versionCheck.reason ?? 'Game version mismatch.');
                return;
              }
              startSyncedBlitzLaunch(msg);
              break;
            }
            case 'HEARTBEAT':
              if (role === 'guest' && cur.pvpPhase === msg.phase) {
                const localRem = Math.max(0, (phaseDeadlineRef.current - performance.now()) / 1000);
                if (Math.abs(localRem - msg.remainingSeconds) > 1.5) {
                  phaseDeadlineRef.current = performance.now() + msg.remainingSeconds * 1000;
                  setPhaseRemainingSeconds(msg.remainingSeconds);
                }
              }
              break;
            case 'PREP_STATUS':
              setRivalHeroLevel(msg.heroLevel);
              setRivalReadyEarly(msg.readyEarly);
              break;
            case 'LEGENDARY_PULL':
              legendaryAlertIdRef.current += 1;
              setRivalLegendaryAlert({
                id: legendaryAlertIdRef.current,
                opponentName: msg.name?.trim() || 'Rival',
              });
              break;
            case 'START_LOCKIN':
              enterLockInPhase(msg.lockInSeconds);
              break;
            case 'LOCK_IN': {
              const validation = validatePvpLoadout(msg.loadout);
              if (!validation.valid) {
                const summary = validation.errors[0] ?? 'Invalid rival loadout.';
                transport.send({ type: 'LOADOUT_REJECTED', reason: summary });
                setLockInError(`Rival loadout rejected: ${summary}`);
                return;
              }
              setRivalLocked(true);
              if (msg.role === 'host') setHostLoadout(msg.loadout);
              if (msg.role === 'guest') setGuestLoadout(msg.loadout);
              break;
            }
            case 'LOADOUT_REJECTED':
              setLockInError(`Match rejected on lock-in: ${msg.reason}`);
              break;
            case 'TURN_ACTION':
              packetArrivalIdRef.current += 1;
              setIncomingTurnAction({
                packet: {
                  seq: msg.seq,
                  turn: msg.turn,
                  action: msg.action,
                  stateHash: msg.stateHash,
                },
                arrivalId: packetArrivalIdRef.current,
              });
              break;
            case 'TURN_ACK':
              packetArrivalIdRef.current += 1;
              setIncomingTurnAck({
                ack: {
                  seq: msg.seq,
                  stateHash: msg.stateHash,
                },
                arrivalId: packetArrivalIdRef.current,
              });
              break;
            case 'PING':
              transport.send({ type: 'PONG', seq: msg.seq });
              break;
            case 'REMATCH':
              setRivalWantsRematch(msg.wantsRematch);
              break;
            default:
              break;
          }
        },
      });

      transportRef.current = transport;
    },
    [closeTransport, enterLockInPhase, soloHeroName, startSyncedBlitzLaunch]
  );

  // Retry JOIN handshake while connected in Wait Lounge until rival's JOIN arrives
  useEffect(() => {
    if (pvpPhase !== 'lobby' || !peerConnected || rivalName || isAiPractice || !pvpRole) {
      return;
    }
    const id = window.setInterval(() => {
      const cur = stateRef.current;
      transportRef.current?.send({
        type: 'JOIN',
        name: cur.pvpDisplayName.trim() || soloHeroName,
        role: pvpRole,
        gameVersion: PVP_GAME_VERSION,
      });
      if (pvpRole === 'host') {
        transportRef.current?.send({ type: 'LOBBY_CONFIG', config: cur.lobbyConfig });
      }
    }, 1500);
    return () => window.clearInterval(id);
  }, [pvpPhase, peerConnected, rivalName, isAiPractice, pvpRole, soloHeroName]);

  // Host triggers synchronized START_BLITZ as soon as both players are Ready in Wait Lounge
  useEffect(() => {
    if (
      pvpPhase !== 'lobby' ||
      pvpRole !== 'host' ||
      !peerConnected ||
      !hostReady ||
      !guestReady ||
      launchTriggeredRef.current
    ) {
      return;
    }
    const seed = ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) & 0x7fffffff) || 1;
    const payload = {
      type: 'START_BLITZ' as const,
      gameVersion: PVP_GAME_VERSION,
      prepSeconds: lobbyConfig.prepSeconds,
      campaignTokens: lobbyConfig.campaignTokens,
      startingGold: lobbyConfig.startingGold,
      lockInSeconds: lobbyConfig.lockInSeconds,
      duelTurnSeconds: lobbyConfig.duelTurnSeconds,
      matchSeed: seed,
    };
    transportRef.current?.send(payload);
    startSyncedBlitzLaunch(payload);
  }, [pvpPhase, pvpRole, peerConnected, hostReady, guestReady, lobbyConfig, startSyncedBlitzLaunch]);

  // Broadcast Stage 1 non-spoiler Prep status whenever Blitz Hero Level or Ready Early changes
  useEffect(() => {
    if (pvpPhase !== 'prep' || isAiPractice || !pvpRole) return;
    transportRef.current?.send({
      type: 'PREP_STATUS',
      role: pvpRole,
      heroLevel: blitzHeroLevel,
      readyEarly: localReadyEarly,
    });
  }, [pvpPhase, isAiPractice, pvpRole, blitzHeroLevel, localReadyEarly]);

  // Notify opponent with a celebratory party-cone alert whenever we acquire a new 5★ card during Blitz Prep
  useEffect(() => {
    if (pvpPhase !== 'prep') {
      seenBlitzFiveStarIdsRef.current.clear();
      return;
    }
    const seen = seenBlitzFiveStarIdsRef.current;
    let newlyAcquiredFiveStar = false;
    for (const owned of blitzOwnedCards) {
      if (getCard(owned.definitionId).stars === 5 && !seen.has(owned.instanceId)) {
        seen.add(owned.instanceId);
        newlyAcquiredFiveStar = true;
      }
    }
    if (newlyAcquiredFiveStar && !isAiPractice && pvpRole) {
      transportRef.current?.send({
        type: 'LEGENDARY_PULL',
        role: pvpRole,
        name: pvpDisplayName.trim() || soloHeroName,
      });
    }
  }, [pvpPhase, blitzOwnedCards, isAiPractice, pvpRole, pvpDisplayName, soloHeroName]);

  // Transition Stage 1 -> Stage 2 when both are Ready Early (or immediately in AI Practice)
  useEffect(() => {
    if (pvpPhase !== 'prep') return;
    if (isAiPractice && localReadyEarly) {
      enterLockInPhase(lobbyConfig.lockInSeconds);
      return;
    }
    if (pvpRole === 'host' && localReadyEarly && rivalReadyEarly) {
      transportRef.current?.send({
        type: 'START_LOCKIN',
        lockInSeconds: lobbyConfig.lockInSeconds,
      });
      enterLockInPhase(lobbyConfig.lockInSeconds);
    }
  }, [pvpPhase, isAiPractice, pvpRole, localReadyEarly, rivalReadyEarly, lobbyConfig.lockInSeconds, enterLockInPhase]);

  // Clock-skew-proof countdown timer for Stage 1 Prep and Stage 2 Lock-In
  useEffect(() => {
    if (pvpPhase !== 'prep' && pvpPhase !== 'lockin') return;
    const tick = window.setInterval(() => {
      const rem = Math.max(0, (phaseDeadlineRef.current - performance.now()) / 1000);
      setPhaseRemainingSeconds(rem);

      if (rem <= 0) {
        if (pvpPhase === 'prep') {
          if (isAiPractice || pvpRole === 'host') {
            if (!isAiPractice) {
              transportRef.current?.send({
                type: 'START_LOCKIN',
                lockInSeconds: lobbyConfig.lockInSeconds,
              });
            }
            enterLockInPhase(lobbyConfig.lockInSeconds);
          } else {
            // Guest safety fallback if Host heartbeat was missed
            enterLockInPhase(lobbyConfig.lockInSeconds);
          }
        } else if (pvpPhase === 'lockin' && !stateRef.current.localLocked) {
          submitLocalLockIn();
        }
      }
    }, 250);

    return () => window.clearInterval(tick);
  }, [pvpPhase, isAiPractice, pvpRole, lobbyConfig.lockInSeconds, enterLockInPhase, submitLocalLockIn]);

  // Host 5-second lightweight HEARTBEAT during Stage 1 Prep & Stage 2 Lock-In
  useEffect(() => {
    if ((pvpPhase !== 'prep' && pvpPhase !== 'lockin') || isAiPractice || pvpRole !== 'host') {
      return;
    }
    const hb = window.setInterval(() => {
      const rem = Math.max(0, Math.round((phaseDeadlineRef.current - performance.now()) / 1000));
      transportRef.current?.send({
        type: 'HEARTBEAT',
        phase: pvpPhase,
        remainingSeconds: rem,
      });
    }, 5000);
    return () => window.clearInterval(hb);
  }, [pvpPhase, isAiPractice, pvpRole]);

  // Transition Stage 2 -> Stage 3 once both loadouts are valid & locked in
  useEffect(() => {
    if (pvpPhase !== 'lockin' || lockInError) return;
    if (hostLoadout && guestLoadout) {
      setPvpPhase('duel');
    }
  }, [pvpPhase, lockInError, hostLoadout, guestLoadout]);

  // Handle agreed Rematch after Stage 3 Duel
  useEffect(() => {
    if (pvpPhase !== 'duel') return;
    if (!isAiPractice && localWantsRematch && rivalWantsRematch) {
      returnToWaitLounge();
    }
  }, [pvpPhase, isAiPractice, localWantsRematch, rivalWantsRematch, returnToWaitLounge]);

  // Exit PvP completely back to Main Menu
  const handleExitPvpToMenu = useCallback(() => {
    closeTransport();
    clearPvEOverlays();
    clearPvpCodeFromUrl();
    usePvpBlitzStore.getState().resetBlitzSession();
    setPvpPhase('off');
    setPvpRoomCode(null);
    setPvpRole(null);
    setIsAiPractice(false);
    setPeerConnected(false);
    setRivalName(null);
    setHostReady(false);
    setGuestReady(false);
    setCountdownValue(null);
    setPvpError(null);
    setScreen('hub');
    setShowWelcome(true);
  }, [clearPvEOverlays, closeTransport]);

  // Existing Solo / Blitz Prep navigation & battle handlers
  const activeStage = getCampaignStage(activeStageNumber) ?? CAMPAIGN_STAGES[0];
  const previewStage =
    previewStageNumber !== null ? getCampaignStage(previewStageNumber) ?? null : null;

  const thiefAsStage: CampaignStage | null = activeThief
    ? {
        stage: 0,
        name: activeThief.enemyName,
        enemyName: activeThief.enemyName,
        enemyLevel: activeThief.enemyLevel,
        enemyMaxHp: activeThief.enemyMaxHp,
        enemyDeck: activeThief.enemyDeck.map(({ cardId, level }) => ({ cardId, level })),
        rewardGold: 0,
        rewardXp: 0,
      }
    : null;

  const performNavigate = (target: ScreenId) => {
    setScreen(target);
    clearPvEOverlays();
  };

  const handleNavigate = (target: ScreenId) => {
    if (screen === 'battle' && activeThief && !thiefBattleResolved) {
      setPendingNavTarget(target);
      setMobileMenuOpen(false);
      return;
    }
    performNavigate(target);
  };

  const handlePreviewStage = (stageNumber: number) => {
    setShowWelcome(false);
    setPreviewStageNumber(stageNumber);
    setMobileMenuOpen(false);
  };

  const handleStartStage = (stageNumber: number) => {
    // In Stage 1 Blitz Prep, launching a Campaign stage consumes 1 Battle Token (win or lose)
    if (pvpPhase === 'prep') {
      const spent = usePvpBlitzStore.getState().spendCampaignToken();
      if (!spent) return;
    }
    setShowWelcome(false);
    clearPvEOverlays();
    setActiveStageNumber(stageNumber);
    setScreen('battle');
  };

  const handleCatchThief = () => {
    if (!pendingThief) return;
    // Thief Hunts cost 0 Campaign Battle Tokens in Blitz Prep!
    const takenGold = getActiveGameState(activeMode).startThiefChase();
    setActiveThief({ ...pendingThief, stakeGold: takenGold });
    setThiefBattleResolved(false);
    setPendingThief(null);
    setPreviewStageNumber(null);
    setPendingNavTarget(null);
    setScreen('battle');
    setMobileMenuOpen(false);
  };

  const handleLetThiefGo = () => {
    setPendingThief(null);
  };

  // Deep-link ?pvp=CODE quick display-name confirmation screen
  if (deepLinkCode) {
    return (
      <div className="min-h-screen bg-[#080c16] text-slate-100 flex items-center justify-center p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const code = deepLinkCode;
            const chosenName = deepLinkNameInput.trim() || soloHeroName;
            clearPvpCodeFromUrl();
            setDeepLinkCode(null);
            connectToRoom(code, 'guest', chosenName);
          }}
          className="w-full max-w-md rounded-2xl border border-amber-500/45 bg-[#101727] p-6 shadow-2xl space-y-5"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl border border-amber-500/45 bg-amber-500/15 flex items-center justify-center text-amber-300 shrink-0">
              <Swords className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Friend Duel Invite
              </div>
              <h1 className="font-display text-xl font-bold text-slate-100">
                Join Room <span className="font-mono text-amber-300">{deepLinkCode}</span>
              </h1>
            </div>
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            Confirm your display name to join your friend&apos;s Wait Lounge. Your Solo Campaign
            save will not be modified.
          </p>

          <div>
            <label
              htmlFor="deeplink-name"
              className="block text-xs font-semibold text-slate-300 mb-1.5"
            >
              Display Name
            </label>
            <input
              id="deeplink-name"
              type="text"
              maxLength={28}
              autoFocus
              value={deepLinkNameInput}
              onChange={(e) => setDeepLinkNameInput(e.target.value)}
              placeholder="Warden of Lineria"
              className="w-full rounded-xl border border-slate-700 focus:border-amber-400 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                clearPvpCodeFromUrl();
                setDeepLinkCode(null);
              }}
              className="px-4 py-2.5 rounded-xl border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-300 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition-colors whitespace-nowrap"
            >
              <Swords className="w-4 h-4" />
              Join Wait Lounge
            </button>
          </div>
        </form>
      </div>
    );
  }

  // PvP Lobby / Wait Lounge
  if (pvpPhase === 'lobby') {
    return (
      <PvpLobbyScreen
        localName={pvpDisplayName}
        onUpdateLocalName={handleUpdatePvpName}
        roomCode={pvpRoomCode}
        role={pvpRole}
        peerConnected={peerConnected}
        rivalName={rivalName}
        config={lobbyConfig}
        hostReady={hostReady}
        guestReady={guestReady}
        countdownValue={countdownValue}
        errorMessage={pvpError}
        onHostRoom={() => connectToRoom(generateRoomCode(), 'host', pvpDisplayName)}
        onJoinRoom={(code) => connectToRoom(code, 'guest', pvpDisplayName)}
        onStartAiPractice={(cfg) => {
          closeTransport();
          setIsAiPractice(true);
          setPvpRole('host');
          setPvpRoomCode(null);
          setPeerConnected(true);
          setRivalName('Iron Vanguard AI');
          const seed = ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) & 0x7fffffff) || 1;
          startSyncedBlitzLaunch({
            prepSeconds: cfg.prepSeconds,
            campaignTokens: cfg.campaignTokens,
            startingGold: cfg.startingGold,
            lockInSeconds: cfg.lockInSeconds,
            duelTurnSeconds: cfg.duelTurnSeconds,
            matchSeed: seed,
          });
        }}
        onUpdateConfig={(next) => {
          if (pvpRole === 'guest') return;
          setLobbyConfig(next);
          if (pvpRole === 'host') {
            setHostReady(false);
            setGuestReady(false);
            transportRef.current?.send({ type: 'LOBBY_CONFIG', config: next });
          }
        }}
        onToggleReady={() => {
          if (!pvpRole || !peerConnected) return;
          if (pvpRole === 'host') {
            const next = !hostReady;
            setHostReady(next);
            transportRef.current?.send({ type: 'READY_TOGGLE', role: 'host', ready: next });
          } else {
            const next = !guestReady;
            setGuestReady(next);
            transportRef.current?.send({ type: 'READY_TOGGLE', role: 'guest', ready: next });
          }
        }}
        onLeaveRoom={() => {
          closeTransport();
          clearPvpCodeFromUrl();
          setPvpRoomCode(null);
          setPvpRole(null);
          setPeerConnected(false);
          setRivalName(null);
          setHostReady(false);
          setGuestReady(false);
          setCountdownValue(null);
          setPvpError(null);
        }}
        onBackToMenu={handleExitPvpToMenu}
      />
    );
  }

  // Stage 2: 1-Minute War Council Lock-In
  if (pvpPhase === 'lockin') {
    return (
      <PvpLockInScreen
        remainingSeconds={phaseRemainingSeconds}
        localName={pvpDisplayName}
        localLocked={localLocked}
        rivalName={rivalName || (isAiPractice ? 'Iron Vanguard AI' : 'Friend')}
        rivalLocked={rivalLocked}
        isAiPractice={isAiPractice}
        loadoutError={lockInError}
        onUpdateLocalName={handleUpdatePvpName}
        onLockIn={submitLocalLockIn}
        onLeaveMatch={handleExitPvpToMenu}
      />
    );
  }

  // Stage 3: 3-Zone Manual PvP Duel Arena
  if (pvpPhase === 'duel' && hostLoadout && guestLoadout) {
    const localSide = pvpRole === 'guest' ? 'enemy' : 'player';
    return (
      <PvpBattleScreen
        key={`pvp-duel-${matchSeed}`}
        matchSeed={matchSeed}
        hostConfig={hostLoadout}
        guestConfig={guestLoadout}
        localSide={localSide}
        duelTurnSeconds={lobbyConfig.duelTurnSeconds}
        isAiPractice={isAiPractice}
        peerConnected={peerConnected}
        incomingAction={incomingTurnAction}
        incomingAck={incomingTurnAck}
        rivalWantsRematch={rivalWantsRematch}
        localWantsRematch={localWantsRematch}
        onSendTurnAction={(packet: PvpTurnActionPacket) => {
          if (!isAiPractice) {
            transportRef.current?.send({
              type: 'TURN_ACTION',
              seq: packet.seq,
              turn: packet.turn,
              action: packet.action,
              stateHash: packet.stateHash,
            });
          }
        }}
        onSendTurnAck={(ack: PvpTurnAckPacket) => {
          if (!isAiPractice) {
            transportRef.current?.send({
              type: 'TURN_ACK',
              seq: ack.seq,
              stateHash: ack.stateHash,
            });
          }
        }}
        onRequestRematch={() => {
          if (isAiPractice) {
            setIsAiPractice(false);
            setPvpRoomCode(null);
            setPvpRole(null);
            returnToWaitLounge();
            return;
          }
          if (!pvpRole) return;
          setLocalWantsRematch(true);
          transportRef.current?.send({ type: 'REMATCH', role: pvpRole, wantsRematch: true });
        }}
        onExitToMenu={handleExitPvpToMenu}
      />
    );
  }

  // Welcome Screen (P2C Solo Campaign vs P2P Friend Duel)
  if (showWelcome && pvpPhase === 'off') {
    return (
      <WelcomeScreen
        onEnterHub={() => {
          setShowWelcome(false);
          setScreen('hub');
        }}
        onQuickBattle={(stageNumber) => {
          setShowWelcome(false);
          setScreen('hub');
          setPreviewStageNumber(stageNumber);
        }}
        onEnterPvp={(displayName) => {
          setPvpDisplayName(displayName || soloHeroName);
          setShowWelcome(false);
          setPvpPhase('lobby');
        }}
      />
    );
  }

  const isBlitzPrep = pvpPhase === 'prep';

  return (
    <ActiveStoreContext.Provider value={activeMode}>
      <div className="min-h-screen bg-[#0b0f1a] text-slate-100 flex flex-col">
        {/* Stage 1 Blitz Prep Sticky Bar */}
        {isBlitzPrep && (
          <PvpBlitzTopBar
            remainingSeconds={phaseRemainingSeconds}
            isAiPractice={isAiPractice}
            localReadyEarly={localReadyEarly}
            rivalName={rivalName || (isAiPractice ? 'Iron Vanguard AI' : 'Friend')}
            rivalHeroLevel={isAiPractice ? blitzHeroLevel : rivalHeroLevel}
            rivalReadyEarly={rivalReadyEarly}
            rivalConnected={peerConnected}
            onToggleReadyEarly={() => {
              playSfx('click', sfxEnabled);
              setLocalReadyEarly((prev) => !prev);
            }}
            onLeaveMatch={handleExitPvpToMenu}
          />
        )}

        {/* Three-Zone Top Navigation Bar */}
        <header
          className={`${
            isBlitzPrep ? 'relative' : 'sticky top-0'
          } z-30 border-b border-slate-800/90 bg-[#0b0f1a]/95 backdrop-blur`}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
            {/* Zone 1: Single-line Brand Wordmark */}
            <button
              type="button"
              onClick={() => handleNavigate('hub')}
              className="font-display text-lg sm:text-xl font-bold tracking-wide text-amber-400 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
            >
              Chronicles of Lineria
            </button>

            {/* Zone 2: 5 Concise Single-Line Navigation Links */}
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-6 text-sm font-medium"
            >
              {NAV_ITEMS.map((item) => {
                const isActive =
                  screen === item.id || (screen === 'battle' && item.id === 'campaign');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'border-amber-400 text-amber-300'
                        : 'border-transparent text-slate-300 hover:text-slate-100 hover:border-slate-600'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: Primary Utility Action */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMusicEnabled(!musicEnabled);
                  playSfx('click', sfxEnabled);
                }}
                aria-pressed={musicEnabled}
                aria-label={musicEnabled ? 'Mute background music' : 'Unmute background music'}
                title={musicEnabled ? 'Music On (click to mute)' : 'Music Off (click to play)'}
                className={`p-2 rounded-lg border transition-colors shrink-0 ${
                  musicEnabled
                    ? 'border-amber-500/45 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200 hover:border-slate-500'
                }`}
              >
                {musicEnabled ? <Music className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>

              {!isBlitzPrep && (
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 hover:border-slate-500 bg-slate-900 text-xs font-semibold text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Settings</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setMobileMenuOpen((o) => !o)}
                className="md:hidden p-2 rounded-lg border border-slate-800 text-slate-300 hover:text-white"
                aria-label="Toggle navigation menu"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {/* Responsive Mobile Drawer */}
          {mobileMenuOpen && (
            <nav
              aria-label="Mobile navigation"
              className="md:hidden border-t border-slate-800 bg-[#0d1322] px-4 py-3 flex flex-wrap gap-2"
            >
              {NAV_ITEMS.map((item) => {
                const isActive = screen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
                      isActive
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-900 text-slate-300 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => handleNavigate('collection')}
                className={`px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
                  screen === 'collection'
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-900 text-slate-300 hover:text-white'
                }`}
              >
                Codex
              </button>
            </nav>
          )}
        </header>

        {/* Main Content Container */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
          {screen === 'hub' && (
            <HubScreen onNavigate={handleNavigate} onStartStage={handlePreviewStage} />
          )}
          {screen === 'campaign' && (
            <CampaignScreen
              onLaunchStage={handlePreviewStage}
              onGoToDeck={() => handleNavigate('deck')}
            />
          )}
          {screen === 'deck' && <DeckBuilderScreen />}
          {screen === 'forge' && <CardForgeScreen />}
          {screen === 'summon' && <SummonScreen />}
          {screen === 'collection' && <CollectionScreen />}
          {screen === 'battle' && (
            <BattleScreen
              key={activeThief ? `thief-${activeThief.id}` : `stage-${activeStage.stage}`}
              stage={thiefAsStage ?? activeStage}
              thiefEncounter={activeThief}
              onThiefEncounter={(encounter) => setPendingThief(encounter)}
              onBattleResolved={() => setThiefBattleResolved(true)}
              onExitToCampaign={() => performNavigate('campaign')}
              onExitToDeck={() => performNavigate('deck')}
              onNextStage={handlePreviewStage}
            />
          )}
        </main>

        {previewStage && (
          <MatchupPreviewModal
            stage={previewStage}
            onClose={() => setPreviewStageNumber(null)}
            onFight={handleStartStage}
            onEditDeck={() => handleNavigate('deck')}
          />
        )}

        {pendingThief && (
          <ThiefEncounterModal
            encounter={pendingThief}
            onCatch={handleCatchThief}
            onLetGo={handleLetThiefGo}
          />
        )}

        {/* Navbar Thief Leave Confirmation Modal */}
        {pendingNavTarget && activeThief && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Confirm leaving Thief Hunt"
          >
            <div className="w-full max-w-sm rounded-xl border border-rose-500/50 bg-[#101624] p-5 shadow-2xl space-y-4">
              <div className="space-y-1.5">
                <h2 className="font-display text-lg font-bold text-rose-300">
                  Leave the Thief Hunt?
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Leaving now lets <strong>{activeThief.enemyName}</strong> escape with your{' '}
                  <strong>{activeThief.stakeGold.toLocaleString()} Gold</strong> stake. There is no
                  rematch.
                </p>
              </div>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setPendingNavTarget(null)}
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-700 hover:border-slate-500 bg-slate-900 text-xs font-semibold text-slate-200"
                >
                  Keep Fighting
                </button>
                <button
                  type="button"
                  onClick={() => performNavigate(pendingNavTarget)}
                  className="flex-1 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white"
                >
                  Leave Battle
                </button>
              </div>
            </div>
          </div>
        )}

        {settingsOpen && !isBlitzPrep && (
          <SettingsModal
            onClose={() => setSettingsOpen(false)}
            onResetComplete={() => {
              performNavigate('hub');
              setShowWelcome(true);
            }}
          />
        )}

        {isBlitzPrep && rivalLegendaryAlert && (
          <PvpLegendaryAlertOverlay
            key={rivalLegendaryAlert.id}
            opponentName={rivalLegendaryAlert.opponentName}
            onDone={() => setRivalLegendaryAlert(null)}
          />
        )}
      </div>
    </ActiveStoreContext.Provider>
  );
}
