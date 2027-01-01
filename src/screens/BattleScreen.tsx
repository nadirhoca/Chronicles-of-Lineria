import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Coins,
  Copy,
  Download,
  Eye,
  FastForward,
  Flame,
  Pause,
  Play,
  RotateCcw,
  ScrollText,
  Shield,
  Skull,
  SkipForward,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import type { BattleState, CampaignStage } from '../types/game';
import { THIEF_IMAGE_URL, getCard, cardImageUrl } from '../data';
import { CAMPAIGN_STAGES } from '../data/campaignStages';
import type { ThiefEncounter } from '../engine/thiefHunt';
import {
  createBattle,
  getBattleSummary,
  getUpcomingReadyCards,
  runBattleToEndDetailed,
  stepTurnDetailed,
  type BattleDeckCardConfig,
} from '../engine/battleEngine';
import { findUnitByInstanceId, type BattleVisualEvent } from '../engine/skillResolver';
import { getHeroMaxHp } from '../engine/heroProgression';
import {
  useGameStore,
  type ThiefVictoryClaimResult,
  type VictoryClaimResult,
} from '../store/useGameStore';
import {
  getActiveGameState,
  useActiveGameStore,
  useGameMode,
  type ActiveStoreMode,
} from '../store/activeStore';
import { usePvpBlitzStore } from '../store/usePvpBlitzStore';
import {
  CardBack,
  CardFace,
  CardInspectModal,
  type StatusInspectInfo,
} from '../components/CardFace';
import { BattleUnitTile } from '../components/BattleUnitTile';
import { playBattleTurnSfx, playSfx } from '../utils/sfx';
import {
  buildBattleLogRecord,
  copyBattleLog,
  downloadBattleLog,
} from '../utils/battleLogExport';

interface BattleScreenProps {
  stage: CampaignStage;
  thiefEncounter?: ThiefEncounter | null;
  onThiefEncounter?: (encounter: ThiefEncounter) => void;
  onBattleResolved?: () => void;
  onExitToCampaign: () => void;
  onExitToDeck: () => void;
  onNextStage: (nextStageNumber: number) => void;
}

interface ArenaTheme {
  label: string;
  arenaBg: string;
  topGlow: string;
  bottomGlow: string;
  borderAccent: string;
  badgeClass: string;
}

function getArenaTheme(stageNumber: number, isThief: boolean): ArenaTheme {
  if (isThief) {
    return {
      label: 'Midnight Ambush',
      arenaBg: 'bg-gradient-to-b from-[#170f1e] via-[#101321] to-[#111524]',
      topGlow: 'bg-rose-500/15',
      bottomGlow: 'bg-amber-500/12',
      borderAccent: 'border-rose-500/35',
      badgeClass: 'border-rose-500/40 bg-rose-950/50 text-rose-200',
    };
  }
  switch (stageNumber) {
    case 1:
    case 3:
      return {
        label: 'Kingdom Frontier',
        arenaBg: 'bg-gradient-to-b from-[#11192c] via-[#0d1424] to-[#101727]',
        topGlow: 'bg-amber-500/12',
        bottomGlow: 'bg-sky-500/10',
        borderAccent: 'border-amber-500/25',
        badgeClass: 'border-amber-500/35 bg-amber-950/40 text-amber-200',
      };
    case 2:
    case 4:
      return {
        label: 'Iron & Ashlands',
        arenaBg: 'bg-gradient-to-b from-[#1a1418] via-[#111420] to-[#101622]',
        topGlow: 'bg-orange-500/14',
        bottomGlow: 'bg-amber-500/10',
        borderAccent: 'border-orange-500/30',
        badgeClass: 'border-orange-500/35 bg-orange-950/40 text-orange-200',
      };
    case 5:
    case 8:
      return {
        label: 'Sylvan Wilds',
        arenaBg: 'bg-gradient-to-b from-[#0e1c1a] via-[#0d1522] to-[#0f1920]',
        topGlow: 'bg-emerald-500/14',
        bottomGlow: 'bg-teal-500/10',
        borderAccent: 'border-emerald-500/30',
        badgeClass: 'border-emerald-500/35 bg-emerald-950/40 text-emerald-200',
      };
    case 6:
      return {
        label: 'Tempest Heights',
        arenaBg: 'bg-gradient-to-b from-[#0f192e] via-[#0c1425] to-[#0f182a]',
        topGlow: 'bg-sky-400/16',
        bottomGlow: 'bg-indigo-500/12',
        borderAccent: 'border-sky-400/30',
        badgeClass: 'border-sky-400/35 bg-sky-950/45 text-sky-200',
      };
    case 7:
    case 10:
      return {
        label: 'Imperial Sanctum',
        arenaBg: 'bg-gradient-to-b from-[#191626] via-[#101424] to-[#141728]',
        topGlow: 'bg-amber-400/16',
        bottomGlow: 'bg-amber-500/12',
        borderAccent: 'border-amber-400/35',
        badgeClass: 'border-amber-400/40 bg-amber-950/45 text-amber-200',
      };
    case 9:
      return {
        label: 'Obsidian Spire',
        arenaBg: 'bg-gradient-to-b from-[#1b111c] via-[#11121f] to-[#121524]',
        topGlow: 'bg-rose-500/16',
        bottomGlow: 'bg-orange-500/10',
        borderAccent: 'border-rose-500/30',
        badgeClass: 'border-rose-500/35 bg-rose-950/45 text-rose-200',
      };
    default:
      return {
        label: 'Lineria Arena',
        arenaBg: 'bg-[#0d1424]',
        topGlow: 'bg-amber-500/10',
        bottomGlow: 'bg-emerald-500/10',
        borderAccent: 'border-slate-700',
        badgeClass: 'border-slate-700 bg-slate-900/70 text-slate-300',
      };
  }
}

const SLOTS = [0, 1, 2, 3, 4];

type GhostOutcome = 'death' | 'exile' | 'resurrect';

interface LaneGhost {
  key: string;
  instanceId: string;
  definitionId: string;
  level: number;
  side: 'player' | 'enemy';
  slotIndex: number;
  outcome: GhostOutcome;
  label: string;
}

function extractLaneGhosts(
  prevBattle: BattleState,
  nextBattle: BattleState,
  events: BattleVisualEvent[],
  stepKey: number
): LaneGhost[] {
  const slotMap = new Map<
    string,
    { side: 'player' | 'enemy'; slotIndex: number; definitionId: string; level: number }
  >();

  for (const side of ['player', 'enemy'] as const) {
    prevBattle.players[side].battlefield.forEach((unit, idx) => {
      slotMap.set(unit.instanceId, {
        side,
        slotIndex: idx,
        definitionId: unit.definitionId,
        level: unit.level,
      });
    });
  }

  const nextDeploySlot: Record<'player' | 'enemy', number> = {
    player: prevBattle.players.player.battlefield.length,
    enemy: prevBattle.players.enemy.battlefield.length,
  };

  for (const ev of events) {
    if (
      ev.type === 'deploy' &&
      ev.targetInstanceId &&
      (ev.actorSide === 'player' || ev.actorSide === 'enemy') &&
      !slotMap.has(ev.targetInstanceId)
    ) {
      const unit =
        findUnitByInstanceId(prevBattle, ev.targetInstanceId) ??
        findUnitByInstanceId(nextBattle, ev.targetInstanceId);
      if (unit) {
        const slotIndex = Math.min(4, nextDeploySlot[ev.actorSide]);
        nextDeploySlot[ev.actorSide] += 1;
        slotMap.set(ev.targetInstanceId, {
          side: ev.actorSide,
          slotIndex,
          definitionId: unit.definitionId,
          level: unit.level,
        });
      }
    }
  }

  const ghostsBySlot = new Map<string, LaneGhost>();
  for (const ev of events) {
    if (
      (ev.type === 'death' || ev.type === 'exile' || ev.type === 'resurrect') &&
      ev.targetInstanceId
    ) {
      const meta = slotMap.get(ev.targetInstanceId);
      if (!meta) continue;
      const slotKey = `${meta.side}-${meta.slotIndex}`;
      if (!ghostsBySlot.has(slotKey)) {
        ghostsBySlot.set(slotKey, {
          key: `${stepKey}-${slotKey}-${ev.targetInstanceId}-${ev.type}`,
          instanceId: ev.targetInstanceId,
          definitionId: meta.definitionId,
          level: meta.level,
          side: meta.side,
          slotIndex: meta.slotIndex,
          outcome: ev.type,
          label:
            ev.label ||
            (ev.type === 'resurrect'
              ? 'RESURRECT!'
              : ev.type === 'exile'
              ? 'EXILED'
              : 'DEFEATED'),
        });
      }
    }
  }

  return Array.from(ghostsBySlot.values());
}

function LaneGhostOverlay({ ghost }: { ghost: LaneGhost }) {
  const card = getCard(ghost.definitionId);
  const isDeath = ghost.outcome === 'death';
  const isExile = ghost.outcome === 'exile';

  const frameClass = isDeath
    ? 'animate-ghost-death border-rose-500/85 bg-slate-950/90 shadow-[0_0_22px_rgba(244,63,94,0.55)]'
    : isExile
    ? 'animate-ghost-exile border-violet-400/85 bg-violet-950/90 shadow-[0_0_24px_rgba(167,139,250,0.65)]'
    : 'animate-ghost-resurrect border-amber-300/90 bg-amber-950/85 shadow-[0_0_26px_rgba(251,191,36,0.75)]';

  const artFilterClass = isDeath
    ? 'grayscale contrast-125 brightness-75'
    : isExile
    ? 'hue-rotate-60 saturate-150 brightness-75'
    : 'sepia-[35%] saturate-150 brightness-110';

  const badgeClass = isDeath
    ? 'border-rose-400/85 bg-rose-950/95 text-rose-200 shadow-[0_0_12px_rgba(244,63,94,0.55)]'
    : isExile
    ? 'border-violet-300/85 bg-violet-950/95 text-violet-100 shadow-[0_0_12px_rgba(167,139,250,0.6)]'
    : 'border-amber-300/95 bg-amber-950/95 text-amber-200 shadow-[0_0_14px_rgba(251,191,36,0.75)]';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-1 z-20 flex items-center justify-center"
    >
      <div
        className={`relative w-full max-w-[146px] ml:max-w-none h-full max-h-[192px] ml:max-h-none rounded-lg border overflow-hidden select-none flex flex-col justify-between ${frameClass}`}
      >
        <img
          src={cardImageUrl(card.id)}
          alt=""
          referrerPolicy="no-referrer"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
          className={`pixelated absolute inset-0 w-full h-full object-cover object-[50%_18%] ${artFilterClass}`}
        />

        {/* Outcome-specific atmospheric tint & SVG FX */}
        {isDeath && (
          <>
            <div className="absolute inset-0 bg-gradient-to-b from-rose-500/50 via-slate-950/55 to-black/85" />
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
              <polyline
                points="78,8 52,42 62,48 24,92"
                fill="none"
                stroke="#fda4af"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>
          </>
        )}

        {isExile && (
          <>
            <div className="absolute inset-0 bg-[radial-gradient(circle,rgba(139,92,246,0.45)_0%,rgba(46,16,101,0.78)_62%,rgba(9,6,24,0.92)_100%)]" />
            <div className="absolute inset-2 rounded-full border-2 border-dashed border-violet-300/80 animate-ghost-vortex-ring" />
          </>
        )}

        {!isDeath && !isExile && (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_65%,rgba(253,224,71,0.52)_0%,rgba(245,158,11,0.34)_52%,rgba(69,26,3,0.45)_100%)]" />
        )}

        {/* Top ghost card name strip */}
        <div className="relative z-10 px-1 py-0.5 bg-slate-950/80 text-[9px] sm:text-[10px] font-semibold text-slate-200 truncate text-center">
          {card.name}
        </div>

        {/* Center outcome badge */}
        <div className="relative z-10 my-auto mx-auto px-1 pb-1 flex items-center justify-center max-w-full">
          <div
            className={`flex flex-col sm:flex-row items-center justify-center gap-0.5 px-1 sm:px-1.5 py-0.5 rounded border font-mono text-[7px] sm:text-[10px] font-extrabold tracking-wider leading-tight text-center max-w-full ${badgeClass}`}
          >
            {isDeath ? (
              <Skull className="w-3 h-3 text-rose-300 shrink-0" />
            ) : isExile ? (
              <Sparkles className="w-3 h-3 text-violet-200 shrink-0" />
            ) : (
              <Flame className="w-3 h-3 text-amber-300 shrink-0" />
            )}
            <span className="truncate max-w-full">{ghost.label}</span>
          </div>
        </div>

        <div className="relative z-10 h-1.5 bg-slate-950/80" />
      </div>
    </div>
  );
}

function buildBattleForStage(
  stage: CampaignStage,
  seed: number,
  mode: ActiveStoreMode,
  thiefEncounter?: ThiefEncounter | null
): { state: BattleState; playerDeck: BattleDeckCardConfig[] } {
  const hero = getActiveGameState(mode).hero;
  const playerDeck: BattleDeckCardConfig[] = hero.deckInstanceIds
    .map((id) => hero.ownedCards.find((c) => c.instanceId === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
    .map((owned) => ({
      instanceId: owned.instanceId,
      cardId: owned.definitionId,
      level: owned.level,
    }));

  const state = createBattle(
    seed,
    {
      name: hero.name,
      level: hero.level,
      maxHp: getHeroMaxHp(hero.level),
      deck: playerDeck,
    },
    thiefEncounter
      ? {
          name: thiefEncounter.enemyName,
          level: thiefEncounter.enemyLevel,
          maxHp: thiefEncounter.enemyMaxHp,
          deck: thiefEncounter.enemyDeck,
        }
      : {
          name: stage.enemyName,
          level: stage.enemyLevel,
          maxHp: stage.enemyMaxHp,
          deck: stage.enemyDeck,
        }
  );

  return { state, playerDeck };
}

export function BattleScreen({
  stage,
  thiefEncounter = null,
  onThiefEncounter,
  onBattleResolved,
  onExitToCampaign,
  onExitToDeck,
  onNextStage,
}: BattleScreenProps) {
  const mode = useGameMode();
  const isThief = Boolean(thiefEncounter);
  const arenaTheme = useMemo(
    () => getArenaTheme(stage.stage, isThief),
    [stage.stage, isThief]
  );
  const sfxEnabled = useGameStore((s) => s.sfxEnabled);
  const claimBattleVictory = useActiveGameStore((s) => s.claimBattleVictory);
  const claimThiefVictory = useActiveGameStore((s) => s.claimThiefVictory);
  const saveBattleLog = useActiveGameStore((s) => s.saveBattleLog);
  const blitzTokens = usePvpBlitzStore((s) => s.campaignTokensRemaining);
  const spendCampaignToken = usePvpBlitzStore((s) => s.spendCampaignToken);

  const initialMatchRef = useRef<{
    seed: number;
    playerDeck: BattleDeckCardConfig[];
    state: BattleState;
  } | null>(null);
  if (initialMatchRef.current === null) {
    const seed = thiefEncounter ? thiefEncounter.seed : Date.now() & 0x7fffffff;
    const built = buildBattleForStage(stage, seed, mode, thiefEncounter);
    initialMatchRef.current = { seed, playerDeck: built.playerDeck, state: built.state };
  }

  const [battle, setBattle] = useState<BattleState>(() => initialMatchRef.current!.state);
  const [matchSeed, setMatchSeed] = useState<number>(() => initialMatchRef.current!.seed);
  const [startingDeck, setStartingDeck] = useState<BattleDeckCardConfig[]>(
    () => initialMatchRef.current!.playerDeck
  );
  const [lastEvents, setLastEvents] = useState<BattleVisualEvent[]>([]);
  const [laneGhosts, setLaneGhosts] = useState<LaneGhost[]>([]);
  const [animKey, setAnimKey] = useState(0);
  const [autoBattle, setAutoBattle] = useState(false);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [deployMode, setDeployMode] = useState<'auto' | 'manual'>('auto');
  const [manualOrder, setManualOrder] = useState<string[]>([]);
  const [logOpen, setLogOpen] = useState(false);
  const [copiedLog, setCopiedLog] = useState(false);
  const [inspectUnitId, setInspectUnitId] = useState<string | null>(null);
  const [inspectRewardCard, setInspectRewardCard] = useState<{
    cardId: string;
    level: number;
  } | null>(null);
  const [inspectStatus, setInspectStatus] = useState<StatusInspectInfo | null>(null);
  const [summaryTab, setSummaryTab] = useState<'player' | 'enemy'>('player');
  const [victoryClaim, setVictoryClaim] = useState<VictoryClaimResult | null>(null);
  const [thiefClaim, setThiefClaim] = useState<ThiefVictoryClaimResult | null>(null);
  const [confirmRetreatOpen, setConfirmRetreatOpen] = useState(false);
  const rewardClaimedRef = useRef(false);
  const ghostTimerRef = useRef<number | null>(null);
  const levelUpTimerRef = useRef<number | null>(null);
  const stepSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      if (ghostTimerRef.current !== null) {
        window.clearTimeout(ghostTimerRef.current);
      }
      if (levelUpTimerRef.current !== null) {
        window.clearTimeout(levelUpTimerRef.current);
      }
    };
  }, []);

  // Resolve inspected unit live from current BattleState so stats/statuses update during Auto-Battle
  const inspectUnit = useMemo(
    () => (inspectUnitId ? findUnitByInstanceId(battle, inspectUnitId) ?? null : null),
    [battle, inspectUnitId]
  );

  // Keep latest snapshot in a ref so we persist battle logs only when the match ends or unmounts,
  // avoiding per-turn localStorage serialization churn during Auto-Battle.
  const latestSnapshotRef = useRef({ battle, stage, matchSeed, startingDeck });
  latestSnapshotRef.current = { battle, stage, matchSeed, startingDeck };

  useEffect(() => {
    if (battle.winner) {
      saveBattleLog(buildBattleLogRecord(battle, stage, matchSeed, startingDeck));
    }
  }, [battle, stage, matchSeed, startingDeck, saveBattleLog]);

  useEffect(() => {
    return () => {
      const snap = latestSnapshotRef.current;
      saveBattleLog(
        buildBattleLogRecord(snap.battle, snap.stage, snap.matchSeed, snap.startingDeck)
      );
    };
  }, [saveBattleLog]);

  const upcomingReadyPlayer = useMemo(() => {
    if (battle.winner || battle.activePlayer !== 'player') return [];
    return getUpcomingReadyCards(battle, 'player');
  }, [battle]);

  // Keep manualOrder synced with currently upcoming ready cards
  useEffect(() => {
    const ids = upcomingReadyPlayer.map((u) => u.instanceId);
    setManualOrder((prev) => {
      const kept = prev.filter((id) => ids.includes(id));
      const added = ids.filter((id) => !kept.includes(id));
      return [...kept, ...added];
    });
  }, [upcomingReadyPlayer]);

  // Compute stepTurnDetailed outside React state updater for React.StrictMode safety
  const executeStep = useCallback(() => {
    if (battle.winner) return;
    const orderArg =
      deployMode === 'manual' && battle.activePlayer === 'player' && manualOrder.length > 0
        ? manualOrder
        : undefined;
    const { state: nextState, events } = stepTurnDetailed(battle, orderArg);

    stepSeqRef.current += 1;
    if (ghostTimerRef.current !== null) {
      window.clearTimeout(ghostTimerRef.current);
      ghostTimerRef.current = null;
    }
    const ghosts = extractLaneGhosts(battle, nextState, events, stepSeqRef.current);
    setLaneGhosts(ghosts);
    if (ghosts.length > 0) {
      ghostTimerRef.current = window.setTimeout(() => {
        setLaneGhosts([]);
        ghostTimerRef.current = null;
      }, 530);
    }

    setBattle(nextState);
    setLastEvents(events);
    setAnimKey((k) => k + 1);

    playBattleTurnSfx(events, sfxEnabled);
  }, [battle, deployMode, manualOrder, sfxEnabled]);

  const handleSkipToResult = useCallback(() => {
    if (battle.winner) return;
    setAutoBattle(false);
    if (ghostTimerRef.current !== null) {
      window.clearTimeout(ghostTimerRef.current);
      ghostTimerRef.current = null;
    }
    setLaneGhosts([]);
    const orderArg =
      deployMode === 'manual' && battle.activePlayer === 'player' && manualOrder.length > 0
        ? manualOrder
        : undefined;
    const { state: finalState, events } = runBattleToEndDetailed(battle, 300, orderArg);
    setBattle(finalState);
    setLastEvents(events);
    setAnimKey((k) => k + 1);
  }, [battle, deployMode, manualOrder]);

  // Claim rewards once when winner is declared
  useEffect(() => {
    if (!battle.winner) return;
    setAutoBattle(false);
    onBattleResolved?.();

    if (battle.winner === 'player' && !rewardClaimedRef.current) {
      rewardClaimedRef.current = true;
      if (thiefEncounter) {
        const result = claimThiefVictory(
          thiefEncounter.tier,
          thiefEncounter.stakeGold,
          (matchSeed ^ 0x5f3759df) & 0x7fffffff
        );
        setThiefClaim(result);
        playSfx('victory', sfxEnabled);
      } else {
        const result = claimBattleVictory(stage.stage, stage.rewardGold, stage.rewardXp);
        setVictoryClaim(result);
        if (result.thiefEncounter && onThiefEncounter) {
          onThiefEncounter(result.thiefEncounter);
        }
        playSfx('victory', sfxEnabled);
        if (result.levelsGained > 0) {
          if (levelUpTimerRef.current !== null) {
            window.clearTimeout(levelUpTimerRef.current);
          }
          levelUpTimerRef.current = window.setTimeout(() => {
            levelUpTimerRef.current = null;
            playSfx('level_up', sfxEnabled);
          }, 260);
        }
      }
    } else if (battle.winner === 'enemy' && !rewardClaimedRef.current) {
      rewardClaimedRef.current = true;
      playSfx('defeat', sfxEnabled);
    }
  }, [
    battle.winner,
    claimBattleVictory,
    claimThiefVictory,
    matchSeed,
    onBattleResolved,
    onThiefEncounter,
    sfxEnabled,
    stage.rewardGold,
    stage.rewardXp,
    stage.stage,
    thiefEncounter,
  ]);

  // Auto-Battle interval loop
  useEffect(() => {
    if (!autoBattle || battle.winner) return;
    const delayMs = speed === 2 ? 420 : 850;
    const timer = window.setTimeout(() => {
      executeStep();
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [autoBattle, battle.winner, battle.turn, battle.activePlayer, speed, executeStep]);

  const handleRematch = () => {
    if (mode === 'pvp_blitz' && !isThief) {
      if (!spendCampaignToken()) return;
    }
    if (ghostTimerRef.current !== null) {
      window.clearTimeout(ghostTimerRef.current);
      ghostTimerRef.current = null;
    }
    if (levelUpTimerRef.current !== null) {
      window.clearTimeout(levelUpTimerRef.current);
      levelUpTimerRef.current = null;
    }
    const nextSeed = (Date.now() + Math.floor(Math.random() * 10000)) & 0x7fffffff;
    const built = buildBattleForStage(stage, nextSeed, mode);
    setMatchSeed(nextSeed);
    setStartingDeck(built.playerDeck);
    setBattle(built.state);
    setLastEvents([]);
    setLaneGhosts([]);
    setAnimKey(0);
    setAutoBattle(false);
    setManualOrder([]);
    setInspectUnitId(null);
    setVictoryClaim(null);
    rewardClaimedRef.current = false;
  };

  const handleCopyLog = async () => {
    const record = buildBattleLogRecord(battle, stage, matchSeed, startingDeck);
    saveBattleLog(record);
    const ok = await copyBattleLog(record, 'txt');
    if (ok) {
      setCopiedLog(true);
      window.setTimeout(() => setCopiedLog(false), 1800);
    }
  };

  const handleDownloadLog = (format: 'json' | 'txt') => {
    const record = buildBattleLogRecord(battle, stage, matchSeed, startingDeck);
    saveBattleLog(record);
    downloadBattleLog(record, format);
  };

  const toggleManualPriority = (instanceId: string) => {
    if (deployMode !== 'manual') return;
    setManualOrder((prev) => {
      if (!prev.includes(instanceId)) return [...prev, instanceId];
      // Move clicked card to the front of deployment priority
      return [instanceId, ...prev.filter((id) => id !== instanceId)];
    });
  };

  const playerState = battle.players.player;
  const enemyState = battle.players.enemy;
  const playerHpPct = Math.max(0, Math.min(100, (playerState.currentHp / playerState.maxHp) * 100));
  const enemyHpPct = Math.max(0, Math.min(100, (enemyState.currentHp / enemyState.maxHp) * 100));
  const playerTurnActive = !battle.winner && battle.activePlayer === 'player';
  const enemyTurnActive = !battle.winner && battle.activePlayer === 'enemy';

  const enemyHeroEvents = lastEvents.filter(
    (e) =>
      e.targetSide === 'enemy' &&
      (e.type === 'hero_damage' || e.type === 'hero_heal' || e.type === 'fatigue')
  );
  const playerHeroEvents = lastEvents.filter(
    (e) =>
      e.targetSide === 'player' &&
      (e.type === 'hero_damage' || e.type === 'hero_heal' || e.type === 'fatigue')
  );

  const enemyHeroWasHit =
    animKey > 0 &&
    enemyHeroEvents.some((e) => e.type === 'hero_damage' || e.type === 'fatigue');
  const enemyHeroWasHealed =
    animKey > 0 && !enemyHeroWasHit && enemyHeroEvents.some((e) => e.type === 'hero_heal');

  const playerHeroWasHit =
    animKey > 0 &&
    playerHeroEvents.some((e) => e.type === 'hero_damage' || e.type === 'fatigue');
  const playerHeroWasHealed =
    animKey > 0 && !playerHeroWasHit && playerHeroEvents.some((e) => e.type === 'hero_heal');

  const nextStageExists = CAMPAIGN_STAGES.some((s) => s.stage === stage.stage + 1);
  const battleSummary = useMemo(
    () => (battle.winner ? getBattleSummary(battle) : null),
    [battle]
  );

  return (
    <div className="space-y-3 sm:space-y-4 ml:space-y-0 ml:flex-1 ml:min-h-0 ml:flex ml:flex-col ml:overflow-hidden">
      {/* Top Arena Command Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 rounded-xl ml:rounded-none border border-slate-800 ml:border-x-0 ml:border-t-0 bg-[#101727]/95 backdrop-blur px-3 py-2.5 sm:px-4 sm:py-3 ml:py-1 safe-x shadow-lg ml:shrink-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (isThief && !battle.winner) {
                setAutoBattle(false);
                setConfirmRetreatOpen(true);
              } else {
                onExitToCampaign();
              }
            }}
            className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 ml:py-1 ml:px-2 rounded-lg border border-slate-700 hover:border-slate-500 bg-slate-900/80 text-xs ml:text-[11px] font-medium text-slate-300 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 ml:w-3 ml:h-3" />
            <span>Retreat</span>
          </button>
          <div className="min-w-0 ml:flex ml:items-center ml:gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="font-display text-sm sm:text-lg ml:text-xs font-bold text-slate-100 truncate">
                {thiefEncounter
                  ? `Thief Hunt: ${thiefEncounter.enemyName}`
                  : `Stage ${stage.stage}: ${stage.name}`}
              </h1>
              <span
                className={`hidden sm:inline-flex ml:hidden items-center px-2 py-0.5 rounded-full border text-[10px] font-semibold uppercase tracking-wider shrink-0 ${arenaTheme.badgeClass}`}
              >
                {arenaTheme.label}
              </span>
            </div>
            <p className="text-[11px] sm:text-xs ml:text-[10px] text-slate-400 tabular-nums whitespace-nowrap">
              Turn <span className="text-slate-200 font-semibold">{battle.turn}</span> ·{' '}
              {thiefEncounter && (
                <>
                  <span className="text-amber-300 font-semibold">
                    {thiefEncounter.stakeGold.toLocaleString()}G
                  </span>
                  {' · '}
                </>
              )}
              <span
                className={
                  battle.activePlayer === 'player'
                    ? 'text-emerald-300 font-semibold'
                    : 'text-rose-300 font-semibold'
                }
              >
                {battle.winner
                  ? battle.winner === 'player'
                    ? 'Victory'
                    : 'Defeat'
                  : battle.activePlayer === 'player'
                  ? 'Your Turn'
                  : `${enemyState.name}'s Turn`}
              </span>
            </p>
          </div>
        </div>

        {/* Mobile Landscape Compact Log Toggle */}
        <div className="hidden ml:flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setLogOpen((o) => !o)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-700 hover:border-slate-500 bg-slate-900 text-[10px] font-semibold text-slate-200 whitespace-nowrap"
          >
            <ScrollText className="w-3 h-3 text-amber-300" />
            Log ({battle.log.length})
          </button>
        </div>

        {/* Turn Controls (Desktop & Portrait — moved to right thumb dock in Mobile Landscape) */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 ml:hidden w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setDeployMode((m) => (m === 'auto' ? 'manual' : 'auto'))}
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
              deployMode === 'manual'
                ? 'border-amber-500/70 bg-amber-500/15 text-amber-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-slate-100'
            }`}
            title="Choose whether ready Waiting Zone cards deploy automatically left-to-right or in your chosen order"
          >
            Deploy: {deployMode === 'auto' ? 'Auto' : 'Manual'}
          </button>

          <button
            type="button"
            onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))}
            className={`inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors tabular-nums whitespace-nowrap ${
              speed === 2
                ? 'border-sky-400/70 bg-sky-500/15 text-sky-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-slate-100'
            }`}
          >
            <FastForward className="w-3.5 h-3.5" />
            {speed}x
          </button>

          <button
            type="button"
            disabled={Boolean(battle.winner)}
            onClick={() => setAutoBattle((a) => !a)}
            className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
              autoBattle
                ? 'border-emerald-500/70 bg-emerald-500/20 text-emerald-200'
                : 'border-slate-700 bg-slate-900 hover:border-slate-500 text-slate-200'
            } disabled:opacity-40`}
          >
            {autoBattle ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {autoBattle ? 'Pause' : 'Auto'}
          </button>

          <button
            type="button"
            disabled={Boolean(battle.winner)}
            onClick={handleSkipToResult}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:border-amber-500/60 hover:text-amber-200 disabled:opacity-40 text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap"
          >
            <FastForward className="w-3.5 h-3.5" />
            Skip
          </button>

          <button
            type="button"
            disabled={Boolean(battle.winner) || autoBattle}
            onClick={executeStep}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-1.5 min-h-[36px] rounded-lg bg-gradient-to-b from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 disabled:from-slate-700 disabled:to-slate-700 disabled:text-slate-400 text-slate-950 text-xs font-bold shadow-sm transition-all whitespace-nowrap"
          >
            <SkipForward className="w-3.5 h-3.5" />
            Next Turn
          </button>
        </div>
      </div>

      {/* Main Battle Grid (Stacked on Desktop/Portrait; 2-Column 100dvh Tabletop in Mobile Landscape) */}
      <div className="space-y-3 sm:space-y-4 ml:space-y-0 ml:flex-1 ml:min-h-0 ml:overflow-hidden ml:grid ml:grid-cols-[minmax(0,1fr)_208px] mlw:grid-cols-[minmax(0,1fr)_242px] ml:gap-2 ml:py-1.5 safe-x safe-b">
        {/* LEFT COLUMN: Enemy Hero Bar + 5-Lane Arena + (Mobile Landscape) Compact Player Hero Bar */}
        <div className="space-y-3 sm:space-y-4 ml:space-y-0 ml:flex ml:flex-col ml:min-h-0 ml:gap-1 ml:overflow-hidden">
          {/* Enemy Hero Command Bar + Waiting Zone */}
          <section
            className={`relative overflow-hidden rounded-xl ml:rounded-lg border p-3 sm:p-4 ml:px-2 ml:py-1 space-y-2.5 sm:space-y-3 ml:space-y-0 transition-all ml:shrink-0 ${
              enemyTurnActive
                ? 'border-rose-500/60 bg-gradient-to-r from-[#1a1322] via-[#131828] to-[#111827] shadow-[0_0_24px_rgba(244,63,94,0.14)]'
                : 'border-slate-800 bg-[#111827]'
            }`}
          >
        {(enemyHeroWasHit || enemyHeroWasHealed) && (
          <div
            key={`enemy-hero-flash-${animKey}`}
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 rounded-xl z-20 ${
              enemyHeroWasHit ? 'animate-hero-hit-flash' : 'animate-hero-heal-flash'
            }`}
          />
        )}
        <div
          key={
            enemyHeroWasHit || enemyHeroWasHealed
              ? `enemy-hero-bar-${animKey}`
              : 'enemy-hero-bar'
          }
          className={`flex flex-col sm:flex-row sm:items-center ml:flex-row ml:items-center justify-between gap-2 sm:gap-3 ml:gap-2 ${
            enemyHeroWasHit
              ? 'animate-hero-hit'
              : enemyHeroWasHealed
              ? 'animate-hero-heal'
              : ''
          }`}
        >
          <div className="flex items-center gap-2.5 sm:gap-3 ml:gap-1.5 min-w-0 flex-1">
            <div
              className={`w-10 h-10 sm:w-12 sm:h-12 ml:w-6 ml:h-6 rounded-xl ml:rounded-md border flex items-center justify-center shrink-0 overflow-hidden ${
                enemyTurnActive
                  ? 'border-rose-400/70 bg-rose-950/50 shadow-[0_0_12px_rgba(244,63,94,0.3)]'
                  : 'border-rose-500/40 bg-rose-950/30'
              }`}
            >
              {thiefEncounter ? (
                <img
                  src={THIEF_IMAGE_URL}
                  alt={enemyState.name}
                  className="pixelated w-full h-full object-cover"
                />
              ) : (
                <Skull className="w-4 h-4 sm:w-5 sm:h-5 ml:w-3.5 ml:h-3.5 text-rose-400" />
              )}
            </div>
            <div className="min-w-0 flex-1 ml:flex ml:items-center ml:justify-between ml:gap-2">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
                <span className="font-display text-sm sm:text-base ml:text-xs font-bold text-slate-100 truncate">
                  {enemyState.name}
                </span>
                <span className="text-xs ml:text-[10px] font-mono text-slate-400 tabular-nums shrink-0">
                  Lv {enemyState.level}
                </span>
                {enemyTurnActive && (
                  <span className="px-1.5 sm:px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/50 text-[9px] sm:text-[10px] ml:hidden font-bold uppercase tracking-wider text-rose-200">
                    Next to Act
                  </span>
                )}
              </div>
              <div className="mt-1 sm:mt-1.5 ml:mt-0 flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
                <div className="relative h-2.5 sm:h-3 ml:h-1.5 w-32 sm:w-64 ml:w-28 rounded-full bg-slate-950 border border-slate-800 overflow-hidden shadow-inner">
                  <div
                    className={`h-full hero-hp-sheen bg-gradient-to-r from-rose-600 to-rose-400 transition-all duration-300 ${
                      enemyHpPct > 0 && enemyHpPct <= 25 ? 'animate-low-hp' : ''
                    }`}
                    style={{ width: `${enemyHpPct}%` }}
                  />
                </div>
                <span className="text-[11px] sm:text-xs ml:text-[10px] font-mono font-semibold text-rose-300 tabular-nums whitespace-nowrap">
                  {enemyState.currentHp.toLocaleString()} / {enemyState.maxHp.toLocaleString()}
                </span>
                {enemyHeroEvents.map((ev, i) => (
                  <span
                    key={`${animKey}-eh-${i}`}
                    className={`px-1 py-0.5 rounded text-[10px] sm:text-xs font-mono font-bold ${
                      ev.type === 'hero_heal'
                        ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/40'
                        : 'bg-rose-950/80 text-rose-300 border border-rose-500/40'
                    }`}
                  >
                    {ev.label}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 text-[10px] sm:text-[11px] ml:text-[9px] font-mono text-slate-300 tabular-nums shrink-0">
            <span className="px-1.5 sm:px-2 py-0.5 sm:py-1 ml:px-1 ml:py-0.5 rounded-md bg-slate-950/80 border border-slate-800">
              D {enemyState.deck.length}
            </span>
            <span className="px-1.5 sm:px-2 py-0.5 sm:py-1 ml:px-1 ml:py-0.5 rounded-md bg-slate-950/80 border border-slate-800">
              W {enemyState.hand.length}/5
            </span>
            <span className="px-1.5 sm:px-2 py-0.5 sm:py-1 ml:px-1 ml:py-0.5 rounded-md bg-slate-950/80 border border-slate-800 text-slate-400">
              C {enemyState.cemetery.length}
            </span>
            {enemyState.exile.length > 0 && (
              <span className="px-1.5 sm:px-2 py-0.5 sm:py-1 ml:px-1 ml:py-0.5 rounded-md bg-violet-950/40 border border-violet-500/30 text-violet-300">
                Ex {enemyState.exile.length}
              </span>
            )}
          </div>
        </div>

        {/* Enemy Waiting Zone (Desktop/Portrait inline; moved to right dock on Mobile Landscape) */}
        <div className="flex ml:hidden items-center gap-2 overflow-x-auto pb-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 shrink-0 w-20">
            Enemy Wait
          </span>
          {enemyState.hand.length === 0 ? (
            <span className="text-xs text-slate-500 italic">No cards waiting</span>
          ) : (
            enemyState.hand.map((unit) => {
              const def = getCard(unit.definitionId);
              const deployingSoon = unit.currentCD <= 1;
              return (
                <button
                  key={unit.instanceId}
                  type="button"
                  onClick={() => setInspectUnitId(unit.instanceId)}
                  className={`relative flex items-center gap-2 rounded-lg border px-2 py-1.5 transition-colors shrink-0 text-left ${
                    deployingSoon
                      ? 'border-rose-400/60 bg-rose-950/30 hover:border-rose-300'
                      : 'border-slate-700/90 bg-slate-950/90 hover:border-rose-400/60'
                  }`}
                >
                  <CardBack className="w-7 h-auto rounded-sm" alt="Enemy waiting card" />
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-200 max-w-[100px] truncate">
                      {def.name}
                    </div>
                    <div className="text-[10px] font-mono text-amber-300 tabular-nums">
                      CD {unit.currentCD} · Lv {unit.level}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Redesigned Stage-Themed 5-Lane Tactical Battlefield Arena */}
      <section
        className={`relative overflow-hidden rounded-2xl ml:rounded-lg border ${arenaTheme.borderAccent} ${arenaTheme.arenaBg} p-2 sm:p-5 ml:p-1.5 shadow-[0_16px_48px_rgba(0,0,0,0.55)] space-y-2.5 sm:space-y-4 ml:space-y-0 ml:flex-1 ml:min-h-0 ml:flex ml:flex-col`}
      >
        {/* Subtle Tactical Floor Grid & Ambient Lighting */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 arena-grid-floor opacity-75"
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[520px] h-[220px] rounded-full blur-[90px] ${arenaTheme.topGlow}`}
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -bottom-24 left-1/2 -translate-x-1/2 w-[520px] h-[220px] rounded-full blur-[90px] ${arenaTheme.bottomGlow}`}
        />

        <div className="relative z-10 space-y-2 sm:space-y-4 ml:space-y-1 ml:flex-1 ml:min-h-0 ml:flex ml:flex-col">
          {/* Enemy Battlefield Row */}
          <div className="ml:flex-1 ml:min-h-0 ml:flex ml:flex-col">
            <div className="flex ml:hidden items-center justify-between mb-1.5 sm:mb-2">
              <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-rose-300/85">
                Enemy Frontline
              </span>
              <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                {enemyState.battlefield.length} / 5 Deployed
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1 sm:gap-3 ml:gap-1 ml:flex-1 ml:min-h-0">
              {SLOTS.map((slotIdx) => {
                const unit = enemyState.battlefield[slotIdx];
                const ghost = laneGhosts.find(
                  (g) => g.side === 'enemy' && g.slotIndex === slotIdx
                );
                return (
                  <div
                    key={`enemy-slot-${slotIdx}`}
                    className={`min-h-[118px] sm:min-h-[208px] ml:min-h-0 ml:h-full rounded-xl ml:rounded-lg border p-0.5 sm:p-1.5 ml:p-0.5 flex items-center justify-center relative overflow-hidden transition-colors ${
                      unit
                        ? 'border-rose-500/35 bg-rose-950/20 shadow-inner'
                        : 'border-slate-800/80 border-dashed bg-slate-950/45'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0.5 left-1 text-[8px] sm:text-[9px] font-mono text-slate-600 tabular-nums z-10"
                    >
                      {slotIdx + 1}
                    </span>
                    {unit ? (
                      <BattleUnitTile
                        unit={unit}
                        side="enemy"
                        slotIndex={slotIdx}
                        events={lastEvents}
                        animKey={animKey}
                        onInspect={(u) => setInspectUnitId(u.instanceId)}
                        onInspectStatus={setInspectStatus}
                      />
                    ) : (
                      <span className="text-[9px] sm:text-[11px] font-mono text-slate-600/80 tabular-nums">
                        L{slotIdx + 1}
                      </span>
                    )}
                    {ghost && <LaneGhostOverlay key={ghost.key} ghost={ghost} />}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Center Tactical Lane Clash & Direct-Strike Conduit */}
          <div className="grid grid-cols-5 gap-1 sm:gap-3 ml:gap-1 items-center py-0.5 ml:py-0 ml:shrink-0">
            {SLOTS.map((slotIdx) => {
              const pUnit = playerState.battlefield[slotIdx];
              const eUnit = enemyState.battlefield[slotIdx];
              const clash = Boolean(pUnit && eUnit);
              const playerOpenLane = Boolean(pUnit && !eUnit);
              const enemyOpenLane = Boolean(!pUnit && eUnit);

              return (
                <div
                  key={`clash-${slotIdx}`}
                  className="flex items-center justify-center gap-1 text-[10px] font-mono"
                >
                  <span
                    className={`h-px flex-1 ${
                      clash
                        ? 'bg-gradient-to-r from-transparent via-amber-400/70 to-amber-400/70'
                        : playerOpenLane
                        ? 'bg-emerald-500/40'
                        : enemyOpenLane
                        ? 'bg-rose-500/40'
                        : 'bg-slate-800/80'
                    }`}
                  />
                  {clash ? (
                    <span
                      title={`Lane ${slotIdx + 1}: Opposing units clash`}
                      className="inline-flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 ml:w-4 ml:h-4 rounded-full border border-amber-400/60 bg-amber-950/70 text-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.28)]"
                    >
                      <Swords className="w-3 h-3 sm:w-3.5 sm:h-3.5 ml:w-2.5 ml:h-2.5" />
                    </span>
                  ) : playerOpenLane ? (
                    <span
                      title={`Lane ${slotIdx + 1}: Unblocked strike on Enemy Hero`}
                      className="inline-flex items-center gap-0.5 px-1 sm:px-1.5 py-0.5 ml:py-0 rounded-full border border-emerald-500/50 bg-emerald-950/70 text-emerald-300 text-[8px] sm:text-[9px] font-bold"
                    >
                      <ArrowUp className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                      <span className="hidden sm:inline ml:hidden">HERO</span>
                    </span>
                  ) : enemyOpenLane ? (
                    <span
                      title={`Lane ${slotIdx + 1}: Enemy threatens your Hero directly`}
                      className="inline-flex items-center gap-0.5 px-1 sm:px-1.5 py-0.5 ml:py-0 rounded-full border border-rose-500/50 bg-rose-950/70 text-rose-300 text-[8px] sm:text-[9px] font-bold"
                    >
                      <ArrowDown className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                      <span className="hidden sm:inline ml:hidden">HERO</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center justify-center w-4 h-4 sm:w-5 sm:h-5 ml:w-3.5 ml:h-3.5 rounded-full border border-slate-800 bg-slate-950/70 text-slate-700">
                      <Swords className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                    </span>
                  )}
                  <span
                    className={`h-px flex-1 ${
                      clash
                        ? 'bg-gradient-to-l from-transparent via-amber-400/70 to-amber-400/70'
                        : playerOpenLane
                        ? 'bg-emerald-500/40'
                        : enemyOpenLane
                        ? 'bg-rose-500/40'
                        : 'bg-slate-800/80'
                    }`}
                  />
                </div>
              );
            })}
          </div>

          {/* Player Battlefield Row */}
          <div className="ml:flex-1 ml:min-h-0 ml:flex ml:flex-col">
            <div className="flex ml:hidden items-center justify-between mb-1.5 sm:mb-2">
              <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-emerald-300/85">
                Your Frontline
              </span>
              <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                {playerState.battlefield.length} / 5 Deployed
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1 sm:gap-3 ml:gap-1 ml:flex-1 ml:min-h-0">
              {SLOTS.map((slotIdx) => {
                const unit = playerState.battlefield[slotIdx];
                const ghost = laneGhosts.find(
                  (g) => g.side === 'player' && g.slotIndex === slotIdx
                );
                return (
                  <div
                    key={`player-slot-${slotIdx}`}
                    className={`min-h-[118px] sm:min-h-[208px] ml:min-h-0 ml:h-full rounded-xl ml:rounded-lg border p-0.5 sm:p-1.5 ml:p-0.5 flex items-center justify-center relative overflow-hidden transition-colors ${
                      unit
                        ? 'border-emerald-500/35 bg-emerald-950/20 shadow-inner'
                        : 'border-slate-800/80 border-dashed bg-slate-950/45'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0.5 left-1 text-[8px] sm:text-[9px] font-mono text-slate-600 tabular-nums z-10"
                    >
                      {slotIdx + 1}
                    </span>
                    {unit ? (
                      <BattleUnitTile
                        unit={unit}
                        side="player"
                        slotIndex={slotIdx}
                        events={lastEvents}
                        animKey={animKey}
                        onInspect={(u) => setInspectUnitId(u.instanceId)}
                        onInspectStatus={setInspectStatus}
                      />
                    ) : (
                      <span className="text-[9px] sm:text-[11px] font-mono text-slate-600/80 tabular-nums">
                        L{slotIdx + 1}
                      </span>
                    )}
                    {ghost && <LaneGhostOverlay key={ghost.key} ghost={ghost} />}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

          {/* Compact Player Hero Mini-Bar (Mobile Landscape only — sits directly beneath Your Frontline) */}
          <section
            className={`hidden ml:flex items-center justify-between gap-2 relative overflow-hidden rounded-lg border px-2 py-1 shrink-0 transition-all ${
              playerTurnActive
                ? 'border-emerald-500/55 bg-gradient-to-r from-[#0f1b24] via-[#111827] to-[#111827]'
                : 'border-slate-800 bg-[#111827]'
            }`}
          >
            {(playerHeroWasHit || playerHeroWasHealed) && (
              <div
                key={`player-hero-flash-ml-${animKey}`}
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 rounded-lg z-20 ${
                  playerHeroWasHit ? 'animate-hero-hit-flash' : 'animate-hero-heal-flash'
                }`}
              />
            )}
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="font-display text-xs font-bold text-slate-100 truncate">
                {playerState.name}
              </span>
              <span className="text-[10px] font-mono text-slate-400 tabular-nums shrink-0">
                Lv {playerState.level}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="relative h-1.5 w-28 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
                <div
                  className={`h-full hero-hp-sheen bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-300 ${
                    playerHpPct > 0 && playerHpPct <= 25 ? 'animate-low-hp' : ''
                  }`}
                  style={{ width: `${playerHpPct}%` }}
                />
              </div>
              <span className="text-[10px] font-mono font-semibold text-emerald-300 tabular-nums whitespace-nowrap">
                {playerState.currentHp.toLocaleString()} / {playerState.maxHp.toLocaleString()}
              </span>
              <span className="px-1 py-0.5 rounded bg-slate-950/80 border border-slate-800 text-[9px] font-mono text-slate-300 tabular-nums">
                D {playerState.deck.length}
              </span>
              <span className="px-1 py-0.5 rounded bg-slate-950/80 border border-slate-800 text-[9px] font-mono text-slate-400 tabular-nums">
                C {playerState.cemetery.length}
              </span>
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN ON MOBILE LANDSCAPE / BOTTOM SECTION ON PORTRAIT & DESKTOP */}
        <section
          className={`relative overflow-hidden rounded-xl ml:rounded-lg border p-3 sm:p-4 ml:p-1.5 space-y-3 sm:space-y-4 ml:space-y-0 ml:flex ml:flex-col ml:min-h-0 ml:h-full ml:gap-1.5 transition-all ${
            playerTurnActive
              ? 'border-emerald-500/55 bg-gradient-to-r from-[#0f1b24] via-[#111827] to-[#111827] shadow-[0_0_24px_rgba(16,185,129,0.12)]'
              : 'border-slate-800 bg-[#111827]'
          }`}
        >
          {(playerHeroWasHit || playerHeroWasHealed) && (
            <div
              key={`player-hero-flash-${animKey}`}
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 rounded-xl z-20 ml:hidden ${
                playerHeroWasHit ? 'animate-hero-hit-flash' : 'animate-hero-heal-flash'
              }`}
            />
          )}

          {/* Waiting Zone Hand (Desktop & Portrait full cards) */}
          <div className="ml:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Your Waiting Zone ({playerState.hand.length} / 5)
              </span>
              {deployMode === 'manual' && upcomingReadyPlayer.length > 1 && (
                <span className="text-xs text-amber-300">
                  Manual Deploy: tap a ready card for Deploy #1
                </span>
              )}
            </div>

            {playerState.hand.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 py-5 text-center text-xs text-slate-500">
                No cards currently in your Waiting Zone.
              </div>
            ) : (
              <div className="flex items-start gap-2.5 sm:gap-3 overflow-x-auto pb-1">
                {playerState.hand.map((unit) => {
                  const manualIdx = manualOrder.indexOf(unit.instanceId);
                  const isReadyNext = upcomingReadyPlayer.some(
                    (u) => u.instanceId === unit.instanceId
                  );
                  return (
                    <div key={unit.instanceId} className="relative shrink-0">
                      {deployMode === 'manual' && isReadyNext && manualIdx !== -1 && (
                        <div className="mb-1 text-center text-[10px] font-mono font-bold text-amber-300 tabular-nums">
                          Deploy #{manualIdx + 1}
                        </div>
                      )}
                      <CardFace
                        cardId={unit.definitionId}
                        level={unit.level}
                        variant="hand"
                        unit={unit}
                        selected={
                          deployMode === 'manual' && manualIdx === 0 && upcomingReadyPlayer.length > 1
                        }
                        onClick={() => {
                          if (deployMode === 'manual' && isReadyNext && upcomingReadyPlayer.length > 1) {
                            toggleManualPriority(unit.instanceId);
                          } else {
                            setInspectUnitId(unit.instanceId);
                          }
                        }}
                      />
                      {deployMode === 'manual' && isReadyNext && upcomingReadyPlayer.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectUnitId(unit.instanceId);
                          }}
                          aria-label={`Inspect ${getCard(unit.definitionId).name}`}
                          title="Inspect card"
                          className="absolute top-6 right-1 p-1 rounded bg-slate-950/90 border border-slate-700 text-slate-200 hover:text-amber-300 transition-colors"
                        >
                          <Eye className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Compact Scrollable Card Dock (Mobile Landscape only) */}
          <div className="hidden ml:flex ml:flex-col ml:flex-1 ml:min-h-0 ml:overflow-y-auto thin-scroll ml:space-y-2">
            {/* Your Waiting Zone compact list */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-bold uppercase tracking-wider text-emerald-300">
                  Your Wait ({playerState.hand.length}/5)
                </span>
                {deployMode === 'manual' && upcomingReadyPlayer.length > 1 && (
                  <span className="text-[9px] text-amber-300">Tap to reorder</span>
                )}
              </div>
              {playerState.hand.length === 0 ? (
                <div className="rounded border border-dashed border-slate-800 bg-slate-950/50 py-2 text-center text-[10px] text-slate-500">
                  No cards waiting
                </div>
              ) : (
                <div className="space-y-1">
                  {playerState.hand.map((unit) => {
                    const def = getCard(unit.definitionId);
                    const manualIdx = manualOrder.indexOf(unit.instanceId);
                    const isReadyNext = upcomingReadyPlayer.some(
                      (u) => u.instanceId === unit.instanceId
                    );
                    const isTopPriority =
                      deployMode === 'manual' && manualIdx === 0 && upcomingReadyPlayer.length > 1;
                    return (
                      <div
                        key={unit.instanceId}
                        className={`w-full flex items-center gap-1 rounded-lg border p-1 transition-colors ${
                          isTopPriority
                            ? 'border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/50'
                            : unit.currentCD === 0
                            ? 'border-emerald-500/50 bg-emerald-950/25'
                            : 'border-slate-800 bg-slate-950/80 hover:border-slate-600'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (deployMode === 'manual' && isReadyNext && upcomingReadyPlayer.length > 1) {
                              toggleManualPriority(unit.instanceId);
                            } else {
                              setInspectUnitId(unit.instanceId);
                            }
                          }}
                          className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                        >
                          <img
                            src={cardImageUrl(def.id)}
                            alt={def.name}
                            className="pixelated w-7 h-9 object-cover rounded shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-bold text-slate-100 truncate leading-tight">
                              {def.name}
                            </div>
                            <div className="text-[9px] font-mono text-slate-400 tabular-nums leading-tight">
                              ATK {unit.currentAtk} · HP {unit.currentHp}
                            </div>
                          </div>
                          <div className="text-right font-mono text-[10px] font-bold tabular-nums shrink-0">
                            {deployMode === 'manual' && isReadyNext && manualIdx !== -1 ? (
                              <span className="text-amber-300">#{manualIdx + 1}</span>
                            ) : unit.currentCD === 0 ? (
                              <span className="text-emerald-300">RDY</span>
                            ) : (
                              <span className="text-amber-300">CD {unit.currentCD}</span>
                            )}
                          </div>
                        </button>
                        {deployMode === 'manual' && isReadyNext && upcomingReadyPlayer.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setInspectUnitId(unit.instanceId)}
                            aria-label={`Inspect ${def.name}`}
                            title="Inspect card"
                            className="p-1 rounded text-slate-400 hover:text-amber-300 shrink-0"
                          >
                            <Eye className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Enemy Waiting Zone compact list */}
            <div className="space-y-1 pt-1.5 border-t border-slate-800/80">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-bold uppercase tracking-wider text-rose-300/85">
                  Enemy Wait ({enemyState.hand.length}/5)
                </span>
              </div>
              {enemyState.hand.length === 0 ? (
                <div className="rounded border border-dashed border-slate-800 bg-slate-950/40 py-1.5 text-center text-[10px] text-slate-500">
                  Empty
                </div>
              ) : (
                <div className="space-y-1">
                  {enemyState.hand.map((unit) => {
                    const def = getCard(unit.definitionId);
                    const deployingSoon = unit.currentCD <= 1;
                    return (
                      <button
                        key={unit.instanceId}
                        type="button"
                        onClick={() => setInspectUnitId(unit.instanceId)}
                        className={`w-full flex items-center gap-1.5 rounded-lg border px-1.5 py-1 text-left transition-colors ${
                          deployingSoon
                            ? 'border-rose-400/60 bg-rose-950/30'
                            : 'border-slate-800 bg-slate-950/75'
                        }`}
                      >
                        <CardBack className="w-5 h-auto rounded-sm shrink-0" alt="Enemy waiting card" />
                        <span className="text-[10px] font-semibold text-slate-200 truncate flex-1">
                          {def.name}
                        </span>
                        <span className="text-[9px] font-mono font-bold text-amber-300 tabular-nums shrink-0">
                          CD {unit.currentCD}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Mobile Landscape Pinned Right-Thumb Battle Controls */}
          <div className="hidden ml:flex ml:flex-col ml:gap-1 ml:pt-1.5 ml:border-t ml:border-slate-800 ml:shrink-0">
            <div className="grid grid-cols-4 gap-1">
              <button
                type="button"
                onClick={() => setDeployMode((m) => (m === 'auto' ? 'manual' : 'auto'))}
                className={`px-1 py-1 rounded border text-[9px] font-semibold text-center whitespace-nowrap ${
                  deployMode === 'manual'
                    ? 'border-amber-500/70 bg-amber-500/15 text-amber-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300'
                }`}
                title="Toggle Auto or Manual deploy order"
              >
                {deployMode === 'auto' ? 'Auto' : 'Man'}
              </button>
              <button
                type="button"
                onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))}
                className={`px-1 py-1 rounded border text-[9px] font-semibold tabular-nums text-center whitespace-nowrap ${
                  speed === 2
                    ? 'border-sky-400/70 bg-sky-500/15 text-sky-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300'
                }`}
              >
                {speed}x
              </button>
              <button
                type="button"
                disabled={Boolean(battle.winner)}
                onClick={() => setAutoBattle((a) => !a)}
                className={`inline-flex items-center justify-center gap-0.5 px-1 py-1 rounded border text-[9px] font-semibold whitespace-nowrap disabled:opacity-40 ${
                  autoBattle
                    ? 'border-emerald-500/70 bg-emerald-500/20 text-emerald-200'
                    : 'border-slate-700 bg-slate-900 text-slate-200'
                }`}
              >
                {autoBattle ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
                <span>{autoBattle ? 'Stop' : 'Play'}</span>
              </button>
              <button
                type="button"
                disabled={Boolean(battle.winner)}
                onClick={handleSkipToResult}
                className="px-1 py-1 rounded border border-slate-700 bg-slate-900 hover:border-amber-500/60 disabled:opacity-40 text-[9px] font-semibold text-slate-200 text-center whitespace-nowrap"
              >
                Skip
              </button>
            </div>
            <button
              type="button"
              disabled={Boolean(battle.winner) || autoBattle}
              onClick={executeStep}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[36px] rounded-lg bg-gradient-to-b from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 disabled:from-slate-700 disabled:to-slate-700 disabled:text-slate-400 text-slate-950 text-xs font-bold shadow-sm transition-all whitespace-nowrap"
            >
              <SkipForward className="w-3.5 h-3.5" />
              Next Turn
            </button>
          </div>

          {/* Player Hero Bar (Desktop & Portrait — hidden in Mobile Landscape where compact bar sits under Arena) */}
          <div
            key={
              playerHeroWasHit || playerHeroWasHealed
                ? `player-hero-bar-${animKey}`
                : 'player-hero-bar'
            }
            className={`pt-3 border-t border-slate-800 flex ml:hidden flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 ${
              playerHeroWasHit
                ? 'animate-hero-hit'
                : playerHeroWasHealed
                ? 'animate-hero-heal'
                : ''
            }`}
          >
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div
                className={`w-10 h-10 sm:w-12 sm:h-12 rounded-xl border flex items-center justify-center shrink-0 ${
                  playerTurnActive
                    ? 'border-emerald-400/70 bg-emerald-950/40 shadow-[0_0_12px_rgba(16,185,129,0.28)]'
                    : 'border-amber-500/40 bg-amber-950/25'
                }`}
              >
                <Shield className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm sm:text-base font-bold text-slate-100 truncate">
                    {playerState.name}
                  </span>
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    Lv {playerState.level}
                  </span>
                  {playerTurnActive && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                      Your Turn
                    </span>
                  )}
                </div>
                <div className="mt-1 sm:mt-1.5 flex flex-wrap items-center gap-2">
                  <div className="relative h-2.5 sm:h-3 w-36 sm:w-64 rounded-full bg-slate-950 border border-slate-800 overflow-hidden shadow-inner">
                    <div
                      className={`h-full hero-hp-sheen bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-300 ${
                        playerHpPct > 0 && playerHpPct <= 25 ? 'animate-low-hp' : ''
                      }`}
                      style={{ width: `${playerHpPct}%` }}
                    />
                  </div>
                  <span className="text-xs font-mono font-semibold text-emerald-300 tabular-nums">
                    {playerState.currentHp.toLocaleString()} / {playerState.maxHp.toLocaleString()} HP
                  </span>
                  {playerHeroEvents.map((ev, i) => (
                    <span
                      key={`${animKey}-ph-${i}`}
                      className={`px-1.5 py-0.5 rounded text-xs font-mono font-bold ${
                        ev.type === 'hero_heal'
                          ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/40'
                          : 'bg-rose-950/80 text-rose-300 border border-rose-500/40'
                      }`}
                    >
                      {ev.label}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-300 tabular-nums shrink-0">
              <span className="px-2 py-1 rounded-md bg-slate-950/80 border border-slate-800">
                Deck {playerState.deck.length}
              </span>
              <span className="px-2 py-1 rounded-md bg-slate-950/80 border border-slate-800 text-slate-400">
                Cem {playerState.cemetery.length}
              </span>
              {playerState.exile.length > 0 && (
                <span className="px-2 py-1 rounded-md bg-violet-950/40 border border-violet-500/30 text-violet-300">
                  Exile {playerState.exile.length}
                </span>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Collapsible Combat Log (Modal overlay on Mobile Landscape when open) */}
      <div
        className={
          logOpen
            ? 'ml:fixed ml:inset-0 ml:z-40 ml:flex ml:items-center ml:justify-center ml:bg-black/75 ml:p-3'
            : 'ml:hidden'
        }
        onClick={() => {
          if (logOpen) setLogOpen(false);
        }}
      >
        <section
          onClick={(e) => e.stopPropagation()}
          className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden ml:w-full ml:max-w-lg ml:max-h-[85dvh] ml:flex ml:flex-col ml:shadow-2xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setLogOpen((o) => !o)}
              className="inline-flex items-center gap-2 text-xs font-semibold text-slate-300 hover:text-slate-100 transition-colors"
            >
              <ScrollText className="w-4 h-4 text-amber-400" />
              <span>Combat Log ({battle.log.length} entries)</span>
              {logOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyLog}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-700 hover:border-slate-500 bg-slate-900 text-[11px] font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
              >
                {copiedLog ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedLog ? 'Copied' : 'Copy Log'}
              </button>
              <button
                type="button"
                onClick={() => handleDownloadLog('json')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-700 hover:border-slate-500 bg-slate-900 text-[11px] font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                JSON
              </button>
            </div>
          </div>

          {logOpen && (
            <div className="border-t border-slate-800 max-h-64 ml:max-h-none ml:flex-1 overflow-y-auto px-4 py-3 space-y-1 font-mono text-xs bg-slate-950/80">
              {[...battle.log].reverse().map((entry, idx) => (
                <div
                  key={`${entry.turn}-${idx}`}
                  className={
                    entry.actor === 'system'
                      ? 'text-amber-300/90'
                      : entry.actor === 'player'
                      ? 'text-emerald-300/90'
                      : 'text-rose-300/90'
                  }
                >
                  <span className="text-slate-500 mr-2 tabular-nums">[T{entry.turn}]</span>
                  {entry.message}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Status Explanation Popover */}
      {inspectStatus && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setInspectStatus(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`${inspectStatus.label} status details`}
        >
          <div
            className="w-full max-w-xs rounded-xl border border-slate-700 bg-[#101624] p-4 shadow-2xl space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-xs font-semibold ${inspectStatus.color}`}
              >
                {inspectStatus.label} · {inspectStatus.turns}t left
              </span>
              <button
                type="button"
                onClick={() => setInspectStatus(null)}
                className="text-xs text-slate-400 hover:text-white px-2 py-1"
              >
                Close
              </button>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">{inspectStatus.description}</p>
          </div>
        </div>
      )}

      {/* Live Inspect Unit Modal */}
      {inspectUnit && (
        <CardInspectModal
          card={getCard(inspectUnit.definitionId)}
          level={inspectUnit.level}
          unit={inspectUnit}
          allies={
            inspectUnit.owner === 'player' ? playerState.battlefield : enemyState.battlefield
          }
          onClose={() => setInspectUnitId(null)}
        />
      )}

      {inspectRewardCard && (
        <CardInspectModal
          card={getCard(inspectRewardCard.cardId)}
          level={inspectRewardCard.level}
          onClose={() => setInspectRewardCard(null)}
        />
      )}

      {/* Thief Retreat Confirmation Modal */}
      {confirmRetreatOpen && thiefEncounter && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm retreat from Thief Hunt"
        >
          <div className="w-full max-w-sm rounded-xl border border-rose-500/50 bg-[#101624] p-5 shadow-2xl space-y-4">
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-bold text-rose-300">
                Let the Thief escape?
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                If you retreat now, <strong>{thiefEncounter.enemyName}</strong> escapes with your{' '}
                <strong>{thiefEncounter.stakeGold.toLocaleString()} Gold</strong>. There is no
                rematch.
              </p>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmRetreatOpen(false)}
                className="flex-1 px-3 py-2 rounded-lg border border-slate-700 hover:border-slate-500 bg-slate-900 text-xs font-semibold text-slate-200"
              >
                Keep Fighting
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmRetreatOpen(false);
                  onExitToCampaign();
                }}
                className="flex-1 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white"
              >
                Retreat
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Victory / Defeat Modal */}
      {battle.winner && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Battle Result"
        >
          <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-xl border border-slate-700 bg-[#101624] p-4 sm:p-6 ml:p-4 shadow-2xl text-center space-y-3 sm:space-y-4">
            <div className="mx-auto w-14 h-14 rounded-xl border border-amber-500/40 bg-slate-950 flex items-center justify-center overflow-hidden">
              {thiefEncounter ? (
                <img
                  src={THIEF_IMAGE_URL}
                  alt={thiefEncounter.enemyName}
                  className="pixelated w-full h-full object-cover"
                />
              ) : battle.winner === 'player' ? (
                <Trophy className="w-7 h-7 text-amber-400" />
              ) : (
                <Skull className="w-7 h-7 text-rose-400" />
              )}
            </div>

            <div>
              <h2
                className={`font-display text-3xl font-bold ${
                  battle.winner === 'player' ? 'text-amber-300' : 'text-rose-400'
                }`}
              >
                {thiefEncounter
                  ? battle.winner === 'player'
                    ? 'Thief Caught!'
                    : 'Thief Escaped'
                  : battle.winner === 'player'
                  ? 'Victory'
                  : 'Defeat'}
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                {thiefEncounter
                  ? `${thiefEncounter.enemyName} · Concluded on Turn ${battle.turn}`
                  : `Stage ${stage.stage}: ${stage.name} · Concluded on Turn ${battle.turn}`}
              </p>
            </div>

            {thiefEncounter ? (
              battle.winner === 'player' && thiefClaim ? (
                <div className="rounded-lg border border-amber-500/35 bg-slate-950/90 p-4 space-y-3 text-sm tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Gold Returned</span>
                    <span className="font-bold text-amber-300 inline-flex items-center gap-1">
                      <Coins className="w-4 h-4" />+{thiefClaim.goldReturned.toLocaleString()}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setInspectRewardCard({ cardId: thiefClaim.cardDef.id, level: 0 })
                    }
                    className="w-full pt-2.5 border-t border-slate-800 flex items-center gap-3 text-left hover:opacity-90 transition-opacity"
                    title={`Inspect ${thiefClaim.cardDef.name}`}
                  >
                    <img
                      src={cardImageUrl(thiefClaim.cardDef.id)}
                      alt={thiefClaim.cardDef.name}
                      className="pixelated w-12 h-16 object-cover rounded border border-amber-500/40 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                        Card Recovered{thiefClaim.usedPity ? ' (Pity Guarantee)' : ''}
                      </div>
                      <div className="font-display text-base font-bold text-slate-100 truncate">
                        {thiefClaim.cardDef.name}
                      </div>
                      <div className="text-xs text-amber-300">
                        {'★'.repeat(thiefClaim.cardDef.stars)} · Lv 0
                      </div>
                    </div>
                  </button>
                </div>
              ) : (
                <div className="rounded-lg border border-rose-500/35 bg-rose-950/25 p-3.5 text-xs text-rose-200 leading-relaxed">
                  <strong>{thiefEncounter.enemyName}</strong> escaped with your{' '}
                  <strong>{thiefEncounter.stakeGold.toLocaleString()} Gold</strong>. No rematch is
                  available.
                </div>
              )
            ) : battle.winner === 'player' && victoryClaim ? (
              <div className="rounded-lg border border-slate-800 bg-slate-950/90 p-4 space-y-2.5 text-sm tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">
                    Gold Earned{victoryClaim.isFirstClear ? ' (3× First Clear)' : ''}
                  </span>
                  <span className="font-bold text-amber-300 inline-flex items-center gap-1">
                    <Coins className="w-4 h-4" />+{victoryClaim.goldAdded.toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">
                    Hero XP Earned{victoryClaim.isFirstClear ? ' (2× First Clear)' : ' (Replay 50%)'}
                  </span>
                  <span className="font-bold text-sky-300 inline-flex items-center gap-1">
                    <Sparkles className="w-4 h-4" />+{victoryClaim.xpAdded.toLocaleString()} XP
                  </span>
                </div>
                {victoryClaim.levelsGained > 0 && (
                  <div className="pt-2 border-t border-slate-800 text-emerald-300 font-semibold">
                    Hero Level Up! Lv {victoryClaim.previousLevel} → Lv {victoryClaim.newLevel}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-400 leading-relaxed">
                Upgrade your cards at the Card Forge, summon stronger allies, or adjust your War Deck
                before challenging {stage.enemyName} again.
              </p>
            )}

            {/* Post-Battle Summary */}
            {battleSummary && (
              <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3.5 text-left space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-200">Battle Summary</span>
                  <div className="inline-flex rounded-md border border-slate-800 overflow-hidden text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSummaryTab('player')}
                      className={`px-2.5 py-1 font-medium transition-colors ${
                        summaryTab === 'player'
                          ? 'bg-emerald-600/30 text-emerald-200'
                          : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Your Cards
                    </button>
                    <button
                      type="button"
                      onClick={() => setSummaryTab('enemy')}
                      className={`px-2.5 py-1 font-medium transition-colors ${
                        summaryTab === 'enemy'
                          ? 'bg-rose-600/30 text-rose-200'
                          : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Enemy Cards
                    </button>
                  </div>
                </div>

                {(() => {
                  const rows =
                    summaryTab === 'player' ? battleSummary.playerCards : battleSummary.enemyCards;
                  const top =
                    summaryTab === 'player'
                      ? battleSummary.topPlayerCard
                      : battleSummary.topEnemyCard;
                  const totalDmg =
                    summaryTab === 'player'
                      ? battleSummary.totalPlayerDamage
                      : battleSummary.totalEnemyDamage;
                  const totalHeal =
                    summaryTab === 'player'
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
                        <button
                          type="button"
                          onClick={() => setInspectUnitId(top.instanceId)}
                          className="w-full flex items-center gap-2.5 rounded-lg border border-amber-500/40 hover:border-amber-400 bg-amber-950/20 p-2 text-left transition-colors"
                          title={`Inspect ${getCard(top.definitionId).name}`}
                        >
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
                        </button>
                      )}

                      <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                        {rows.map((row) => {
                          const def = getCard(row.definitionId);
                          return (
                            <button
                              key={row.instanceId}
                              type="button"
                              onClick={() => setInspectUnitId(row.instanceId)}
                              className="w-full flex items-center justify-between gap-2 rounded-md px-1 py-0.5 hover:bg-slate-800/70 text-xs tabular-nums text-left transition-colors"
                              title={`Inspect ${def.name}`}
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
                            </button>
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
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              {!isThief && battle.winner === 'player' && nextStageExists && (
                <button
                  type="button"
                  disabled={mode === 'pvp_blitz' && blitzTokens <= 0}
                  onClick={() => onNextStage(stage.stage + 1)}
                  className="flex-1 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap"
                >
                  {mode === 'pvp_blitz' && blitzTokens <= 0 ? '0 Tokens' : 'Next Stage'}
                </button>
              )}
              {!isThief && (
                <button
                  type="button"
                  disabled={mode === 'pvp_blitz' && blitzTokens <= 0}
                  onClick={handleRematch}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-700 hover:border-slate-500 disabled:opacity-45 bg-slate-900 text-slate-100 font-semibold text-sm transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" />
                  {mode === 'pvp_blitz' ? 'Rematch (-1)' : 'Rematch'}
                </button>
              )}
              {battle.winner === 'enemy' && (
                <button
                  type="button"
                  onClick={onExitToDeck}
                  className="flex-1 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap"
                >
                  Edit Deck
                </button>
              )}
              <button
                type="button"
                onClick={onExitToCampaign}
                className={`flex-1 px-4 py-2.5 rounded-lg text-sm transition-colors whitespace-nowrap ${
                  isThief && battle.winner === 'player'
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold'
                    : 'border border-slate-700 hover:border-slate-500 text-slate-300 hover:text-slate-100 font-medium'
                }`}
              >
                {isThief ? 'Back to Campaign' : 'Campaign'}
              </button>
            </div>

            <div className="pt-3 border-t border-slate-800 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleCopyLog}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 hover:border-slate-500 bg-slate-900 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
              >
                {copiedLog ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedLog ? 'Log Copied' : 'Copy Battle Log'}
              </button>
              <button
                type="button"
                onClick={() => handleDownloadLog('json')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 hover:border-slate-500 bg-slate-900 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download JSON
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
