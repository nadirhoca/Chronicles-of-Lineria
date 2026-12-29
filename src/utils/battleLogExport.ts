import type { BattleLogEntry, BattleState, CampaignStage } from '../types/game';
import { getCard } from '../data';
import type { BattleDeckCardConfig } from '../engine/battleEngine';

export interface LoggedDeckCard {
  cardId: string;
  name: string;
  level: number;
  cost: number;
}

export interface BattleLogRecord {
  recordedAt: string;
  seed: number;
  stage: number;
  stageName: string;
  winner: 'player' | 'enemy' | null;
  totalTurns: number;
  player: {
    name: string;
    level: number;
    maxHp: number;
    finalHp: number;
    deck: LoggedDeckCard[];
    remainingDeck: number;
    remainingHand: number;
    remainingBattlefield: number;
    cemeteryCount: number;
    exileCount: number;
  };
  enemy: {
    name: string;
    level: number;
    maxHp: number;
    finalHp: number;
    deck: LoggedDeckCard[];
    remainingDeck: number;
    remainingHand: number;
    remainingBattlefield: number;
    cemeteryCount: number;
    exileCount: number;
  };
  log: BattleLogEntry[];
}

export function buildBattleLogRecord(
  battle: BattleState,
  stage: CampaignStage,
  seed: number,
  playerStartingDeck: BattleDeckCardConfig[]
): BattleLogRecord {
  const mapDeck = (cards: Array<{ cardId: string; level: number }>): LoggedDeckCard[] =>
    cards.map((c) => {
      const def = getCard(c.cardId);
      return {
        cardId: c.cardId,
        name: def.name,
        level: c.level,
        cost: def.cost,
      };
    });

  const p = battle.players.player;
  const e = battle.players.enemy;

  return {
    recordedAt: new Date().toISOString(),
    seed,
    stage: stage.stage,
    stageName: stage.name,
    winner: battle.winner,
    totalTurns: battle.turn,
    player: {
      name: p.name,
      level: p.level,
      maxHp: p.maxHp,
      finalHp: p.currentHp,
      deck: mapDeck(playerStartingDeck),
      remainingDeck: p.deck.length,
      remainingHand: p.hand.length,
      remainingBattlefield: p.battlefield.length,
      cemeteryCount: p.cemetery.length,
      exileCount: p.exile.length,
    },
    enemy: {
      name: e.name,
      level: e.level,
      maxHp: e.maxHp,
      finalHp: e.currentHp,
      deck: mapDeck(stage.enemyDeck),
      remainingDeck: e.deck.length,
      remainingHand: e.hand.length,
      remainingBattlefield: e.battlefield.length,
      cemeteryCount: e.cemetery.length,
      exileCount: e.exile.length,
    },
    log: battle.log,
  };
}

export function formatBattleLogText(record: BattleLogRecord): string {
  const lines: string[] = [
    `=== Chronicles of Lineria — Battle Log ===`,
    `Timestamp: ${record.recordedAt}`,
    `Stage: ${record.stage} (${record.stageName})`,
    `Seed: ${record.seed}`,
    `Result: ${record.winner ? (record.winner === 'player' ? 'VICTORY (Player)' : 'DEFEAT (Enemy)') : 'IN PROGRESS'}`,
    `Total Turns: ${record.totalTurns}`,
    ``,
    `Player: ${record.player.name} (Lv ${record.player.level}) — HP ${record.player.finalHp}/${record.player.maxHp}`,
    `Player Deck: ${record.player.deck.map((c) => `${c.cardId}(Lv${c.level})`).join(', ')}`,
    `Enemy: ${record.enemy.name} (Lv ${record.enemy.level}) — HP ${record.enemy.finalHp}/${record.enemy.maxHp}`,
    `Enemy Deck: ${record.enemy.deck.map((c) => `${c.cardId}(Lv${c.level})`).join(', ')}`,
    ``,
    `--- Turn-by-Turn Log (${record.log.length} entries) ---`,
    ...record.log.map((entry) => `[T${entry.turn}] [${entry.actor}] ${entry.message}`),
  ];
  return lines.join('\n');
}

export function downloadBattleLog(record: BattleLogRecord, format: 'json' | 'txt' = 'json'): void {
  const content =
    format === 'json' ? JSON.stringify(record, null, 2) : formatBattleLogText(record);
  const mime = format === 'json' ? 'application/json' : 'text/plain;charset=utf-8';
  const resultTag = record.winner ?? 'in-progress';
  const filename = `lineria-stage${record.stage}-${resultTag}-seed${record.seed}.${format}`;

  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function copyBattleLog(
  record: BattleLogRecord,
  format: 'json' | 'txt' = 'txt'
): Promise<boolean> {
  const content =
    format === 'json' ? JSON.stringify(record, null, 2) : formatBattleLogText(record);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(content);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = content;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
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
