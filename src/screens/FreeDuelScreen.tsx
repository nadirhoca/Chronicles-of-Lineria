import type { FreeDuelAiStyle, FreeDuelRules, FreeDuelTurnSeconds } from '../engine/freeDuel';
import type { PvpRole } from '../utils/pvpTransport';
import { FreeDuelBuilderView } from './freeDuel/FreeDuelBuilderView';
import { FreeDuelLoungeView } from './freeDuel/FreeDuelLoungeView';

export interface FreeDuelScreenProps {
  phase: 'lounge' | 'build';
  localName: string;
  onUpdateLocalName: (name: string) => void;
  rules: FreeDuelRules;
  duelTurnSeconds: FreeDuelTurnSeconds;
  onUpdateRules: (nextRules: FreeDuelRules, nextTurnSeconds: FreeDuelTurnSeconds) => void;
  aiStyle: FreeDuelAiStyle;
  onChangeAiStyle: (style: FreeDuelAiStyle) => void;
  deckCardIds: string[];
  onChangeDeckCardIds: (nextIds: string[]) => void;
  roomCode: string | null;
  role: PvpRole | null;
  peerConnected: boolean;
  rivalName: string | null;
  hostReady: boolean;
  guestReady: boolean;
  localLocked: boolean;
  rivalLocked: boolean;
  errorMessage: string | null;
  lockError: string | null;
  onHostRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: () => void;
  onProceedSoloToBuild: () => void;
  onBackToLoungeFromBuild: () => void;
  onStartSoloDuel: () => void;
  onLockP2pDeck: () => void;
  onBackToMenu: () => void;
}

export function FreeDuelScreen(props: FreeDuelScreenProps) {
  const inRoom = Boolean(props.roomCode && props.role);
  const isHost = props.role === 'host';
  const isGuest = props.role === 'guest';

  if (props.phase === 'build') {
    return (
      <FreeDuelBuilderView
        inRoom={inRoom}
        isHost={isHost}
        isGuest={isGuest}
        peerConnected={props.peerConnected}
        rules={props.rules}
        duelTurnSeconds={props.duelTurnSeconds}
        aiStyle={props.aiStyle}
        deckCardIds={props.deckCardIds}
        onChangeDeckCardIds={props.onChangeDeckCardIds}
        rivalName={props.rivalName}
        localLocked={props.localLocked}
        rivalLocked={props.rivalLocked}
        lockError={props.lockError}
        onLeaveRoom={props.onLeaveRoom}
        onBackToLoungeFromBuild={props.onBackToLoungeFromBuild}
        onStartSoloDuel={props.onStartSoloDuel}
        onLockP2pDeck={props.onLockP2pDeck}
      />
    );
  }

  return (
    <FreeDuelLoungeView
      localName={props.localName}
      onUpdateLocalName={props.onUpdateLocalName}
      rules={props.rules}
      duelTurnSeconds={props.duelTurnSeconds}
      onUpdateRules={props.onUpdateRules}
      aiStyle={props.aiStyle}
      onChangeAiStyle={props.onChangeAiStyle}
      deckCardIds={props.deckCardIds}
      roomCode={props.roomCode}
      role={props.role}
      peerConnected={props.peerConnected}
      rivalName={props.rivalName}
      hostReady={props.hostReady}
      guestReady={props.guestReady}
      errorMessage={props.errorMessage}
      onHostRoom={props.onHostRoom}
      onJoinRoom={props.onJoinRoom}
      onLeaveRoom={props.onLeaveRoom}
      onToggleReady={props.onToggleReady}
      onProceedSoloToBuild={props.onProceedSoloToBuild}
      onBackToMenu={props.onBackToMenu}
    />
  );
}