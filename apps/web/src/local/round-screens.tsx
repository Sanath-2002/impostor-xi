import { ArrowRight, RotateCcw, Trophy, Users } from 'lucide-react';
import type { GameState, OutcomeReason } from '@impostor/shared';
import { Button, Screen } from '../ui';
import { categoryNames, difficultyNames } from '../game-settings';
import { RoundTimer } from '../round-timer';
import { requirePlayer } from './model';
import type { LocalSession } from './model';

export function ClueScreen({ session, onContinue }: { session: LocalSession; onContinue: () => void }) {
  const { round } = session.game;
  if (!round) throw new Error('Clue screen needs a round');
  const player = requirePlayer(session.players, round.orderedPlayerIds[round.turnIndex]!);
  return <Screen title={`${player.name}’s clue`} label={`Clues · ${round.turnIndex + 1} of ${round.orderedPlayerIds.length}`}>
    <div className="panel phase-panel">
      <p className="lede">Give one clue aloud, or pass. Keep the footballer’s name to yourself.</p>
      {round.deadlineAt !== null && <RoundTimer deadlineAt={round.deadlineAt} />}
    </div>
    <Button onClick={onContinue}>Finish turn <ArrowRight size={19} aria-hidden /></Button>
  </Screen>;
}

export function DiscussionScreen({ deadlineAt, onContinue }: { deadlineAt: number | null; onContinue: () => void }) {
  return <Screen title="Discuss together" label="Discussion">
    <div className="panel phase-panel">
      <p className="lede">Talk through the clues. When the group is ready, pass the device around to vote in private.</p>
      {deadlineAt !== null && <RoundTimer deadlineAt={deadlineAt} />}
    </div>
    <Button onClick={onContinue}>Start voting <ArrowRight size={19} aria-hidden /></Button>
  </Screen>;
}

export const reasonText: Record<OutcomeReason, string> = {
  NO_VOTES: 'Nobody cast a vote against a player.',
  TIE: 'The highest vote count was tied.',
  INNOCENT_ACCUSED: 'An innocent player received the most votes.',
  GUESS_CORRECT: 'The impostor guessed the footballer.',
  GUESS_WRONG: 'You caught the impostor, and their guess was wrong.',
  GUESS_TIMEOUT: 'You caught the impostor, and time ran out on the guess.',
};

export function Results({ session, onRematch }: { session: LocalSession; onRematch: () => void }) {
  const { game, players } = session;
  if (game.phase !== 'RESULTS') throw new Error('Results screen needs a completed round');
  const { round, scores } = game;
  const { outcome } = round;
  const impostor = requirePlayer(players, round.impostorId);
  const winner = outcome.winner === 'impostor' ? 'Impostor wins' : 'Innocents win';

  return <Screen title={winner} label="Round result">
    <section className="panel result-banner" aria-label="Footballer and impostor">
      <Trophy size={29} aria-hidden />
      <div>
        <p className="eyebrow">The footballer</p>
        <h2>{round.footballer.name}</h2>
        <p>{impostor.name} was the impostor. {reasonText[outcome.reason]}</p>
      </div>
    </section>
    <table className="score-table">
      <caption>Scoreboard</caption>
      <thead><tr><th scope="col">Player</th><th scope="col">Round</th><th scope="col">Total</th></tr></thead>
      <tbody>{players.map((player) => <tr key={player.id}>
        <th scope="row">{player.name}</th>
        <td>{(outcome.points.get(player.id) ?? 0) > 0 ? '+' : ''}{outcome.points.get(player.id) ?? 0}</td>
        <td>{scores.get(player.id) ?? 0}</td>
      </tr>)}</tbody>
    </table>
    <section className="panel vote-breakdown">
      <h2>Votes</h2>
      <ul>{players.map((player) => {
        const targetId = round.votes.get(player.id);
        const targetName = targetId ? requirePlayer(players, targetId).name : targetId === null ? 'Abstained' : 'No vote';
        return <li key={player.id}><span>{player.name}</span><span>{targetName}</span></li>;
      })}</ul>
    </section>
    <Button onClick={onRematch}><RotateCcw size={19} aria-hidden /> Rematch</Button>
  </Screen>;
}

export function LocalLobby({ session, onStart }: { session: LocalSession; onStart: () => void }) {
  const { settings, timedVerbal }: GameState = session.game;
  return <Screen title="Ready for a rematch?" label="Pass & Play">
    <div className="panel phase-panel">
      <p className="lede"><Users size={20} aria-hidden /> {session.players.length} players · {categoryNames[settings.category]} · {difficultyNames[settings.difficulty]}</p>
      <p>Scores carry forward. {timedVerbal ? 'Clue and discussion timers are on.' : 'Clues and discussion are untimed.'}</p>
    </div>
    <Button onClick={onStart}>Start next round <ArrowRight size={19} aria-hidden /></Button>
  </Screen>;
}
