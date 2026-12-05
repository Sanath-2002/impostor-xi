import { ArrowLeft, BookOpen, LogOut } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { eligibleFootballers, releaseDataset } from '@impostor/dataset';
import { createGame, nextDeadline, reduceGame } from '@impostor/shared';
import type { GameAction, GameState, Settings } from '@impostor/shared';
import { RuleList } from '../home';
import { Button, Modal, SettingsButton, Wordmark } from '../ui';
import { useReducedMotion } from '../use-motion';
import { drawIndex, requirePlayer } from './model';
import type { LocalSession, Player } from './model';
import { GuessForm, PrivateTurn, RoleCard, VoteForm } from './private-turn';
import { ClueScreen, DiscussionScreen, LocalLobby, Results } from './round-screens';
import { Setup } from './setup';

function RoundScreen({ session, dispatch, onStart, privacyEpoch }: {
  session: LocalSession;
  dispatch: (action: GameAction) => void;
  onStart: () => void;
  privacyEpoch: number;
}) {
  const { game, players } = session;
  if (game.phase === 'LOBBY') return <LocalLobby session={session} onStart={onStart} />;
  const { round } = game;
  const { id: roundId, orderedPlayerIds } = round;
  const privateKey = `${roundId}:${privacyEpoch}`;

  switch (game.phase) {
    case 'REVEAL': {
      const playerId = orderedPlayerIds.find((id) => !round.readyIds.has(id))!;
      const player = requirePlayer(players, playerId);
      const impostor = playerId === round.impostorId;
      return <PrivateTurn kind="Role reveal" playerName={player.name} key={`${privateKey}:reveal:${player.id}`}
        progress={`${round.readyIds.size + 1} of ${orderedPlayerIds.length}`}>
        {() => <RoleCard footballer={impostor ? null : round.footballer.name} settings={game.settings}
          onConfirm={() => dispatch({ type: 'ready', playerId, roundId })} />}
      </PrivateTurn>;
    }
    case 'CLUES': {
      const playerId = orderedPlayerIds[round.turnIndex]!;
      return <ClueScreen key={`${roundId}:clue:${round.turnIndex}`} session={session}
        onContinue={() => dispatch({ type: 'clue', playerId, roundId, text: null })} />;
    }
    case 'DISCUSSION':
      return <DiscussionScreen deadlineAt={round.deadlineAt} onContinue={() => dispatch({ type: 'finish-discussion', roundId })} />;
    case 'VOTING': {
      const playerId = orderedPlayerIds.find((id) => !round.votes.has(id))!;
      const player = requirePlayer(players, playerId);
      return <PrivateTurn kind="Private vote" playerName={player.name} key={`${privateKey}:vote:${player.id}`}
        progress={`${round.votes.size + 1} of ${orderedPlayerIds.length}`}>
        {(conceal) => <VoteForm players={players} voterId={playerId} onConceal={conceal}
          onVote={(targetId) => dispatch({ type: 'vote', playerId, roundId, targetId })} />}
      </PrivateTurn>;
    }
    case 'FINAL_GUESS':
      return <PrivateTurn kind="Final guess" playerName="the impostor" key={`${privateKey}:guess`}>
        {(conceal) => <GuessForm onConceal={conceal}
          onGuess={(text) => dispatch({ type: 'guess', playerId: round.impostorId, roundId, text })} />}
      </PrivateTurn>;
    case 'RESULTS':
      return <Results session={session} onRematch={() => dispatch({ type: 'rematch', roundId })} />;
  }
}

export default function LocalGame() {
  const [session, setSession] = useState<LocalSession | null>(null);
  const [modal, setModal] = useState<'settings' | 'rules' | 'leave' | null>(null);
  const [privacyEpoch, setPrivacyEpoch] = useState(0);
  const [reducedMotion, setReducedMotion] = useReducedMotion();
  const [wasReloaded] = useState(() => (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload');
  const game = session?.game;

  const dispatch = useCallback((action: GameAction) => {
    const now = Date.now();
    setSession((current) => {
      if (!current) return current;
      const { state } = reduceGame(current.game, action, now);
      return state === current.game ? current : { ...current, game: state };
    });
  }, []);

  useEffect(() => {
    const deadline = game && nextDeadline(game);
    if (!deadline) return;
    const timeout = window.setTimeout(() => dispatch({ type: 'timer', deadline }), Math.max(0, deadline.at - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [dispatch, game]);

  function startRound(players: readonly Player[], base: GameState) {
    const update = reduceGame(base, {
      type: 'start',
      roundId: `local-${base.version + 1}`,
      participantIds: players.map(({ id }) => id),
      pool: eligibleFootballers(releaseDataset, base.settings),
      draw: drawIndex,
    }, Date.now());
    if (update.ok) setSession({ players, game: update.state });
  }

  function openModal(name: 'settings' | 'rules' | 'leave') {
    setPrivacyEpoch((epoch) => epoch + 1);
    setModal(name);
  }

  return (
    <div className="game-shell">
      <header className="site-header">
        <Wordmark onClick={(event) => {
          if (!session || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          openModal('leave');
        }} />
        <SettingsButton onClick={() => openModal('settings')} />
      </header>
      <main className="game-main">
        {session
          ? <RoundScreen session={session} dispatch={dispatch} privacyEpoch={privacyEpoch}
            onStart={() => startRound(session.players, session.game)} />
          : <Setup wasReloaded={wasReloaded} onStart={(players, settings: Settings, timed) => startRound(players, createGame('local', settings, timed))} />}
      </main>
      {modal === 'settings' && <Modal title="Settings" onClose={() => setModal(null)}>
        <label className="checkbox-row motion-setting">
          <input type="checkbox" checked={reducedMotion} onChange={(event) => setReducedMotion(event.target.checked)} />
          <span><strong>Reduce motion</strong><small>Limit transitions during the game.</small></span>
        </label>
        <Button variant="secondary" onClick={() => setModal('rules')}><BookOpen size={19} aria-hidden /> How to Play</Button>
        {session && <Button variant="quiet" onClick={() => setModal('leave')}><LogOut size={19} aria-hidden /> Leave game</Button>}
      </Modal>}
      {modal === 'rules' && <Modal title="How to Play" onClose={() => setModal(null)}>
        <RuleList />
        <Button variant="quiet" onClick={() => setModal('settings')}><ArrowLeft size={18} aria-hidden /> Settings</Button>
      </Modal>}
      {modal === 'leave' && <Modal title="Leave this game?" onClose={() => setModal(null)}>
        <p className="lede">The current game and all scores on this device will be cleared.</p>
        <div className="action-row">
          <Button variant="secondary" onClick={() => setModal(null)}>Keep playing</Button>
          <a className="button button--danger" href="/">Leave game</a>
        </div>
      </Modal>}
    </div>
  );
}
