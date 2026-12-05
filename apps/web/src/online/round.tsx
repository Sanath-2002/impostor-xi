import { ArrowRight, Check, Eye, RotateCcw, Trophy } from 'lucide-react';
import { useState } from 'react';
import { clueTextSchema } from '@impostor/shared';
import type { PrivateSnapshot } from '@impostor/shared';
import { GuessForm, RoleCard, VoteForm } from '../local/private-turn';
import { reasonText } from '../local/round-screens';
import { RoundTimer } from '../round-timer';
import { Button, Screen } from '../ui';
import type { RoomConnection } from './connection';

interface StageProps {
  snapshot: PrivateSnapshot;
  receivedAt: number;
  connection: RoomConnection;
  busy: boolean;
}

function Timer({ snapshot, receivedAt }: Pick<StageProps, 'snapshot' | 'receivedAt'>) {
  return snapshot.deadlineAt === null ? null : <RoundTimer deadlineAt={snapshot.deadlineAt} serverNow={snapshot.serverNow} receivedAt={receivedAt} />;
}

function Clues({ snapshot }: { snapshot: PrivateSnapshot }) {
  if (!snapshot.clues.length) return null;
  return <section className="panel clue-list" aria-label="Submitted clues">
    <h2>Submitted clues</h2>
    <ol>{snapshot.clues.map(({ playerId, text }) =>
      <li key={playerId}><strong>{snapshot.players.find((player) => player.id === playerId)?.name ?? 'Player'}</strong><p>{text ?? 'Passed'}</p></li>
    )}</ol>
  </section>;
}

function Reveal({ snapshot, receivedAt, connection, busy }: StageProps) {
  const [open, setOpen] = useState(false);
  return <Screen title="Your role" label="Role reveal">
    <div className="phase-timing"><Timer snapshot={snapshot} receivedAt={receivedAt} />
      <span className="microcopy" role="status">{snapshot.readyCount} of {snapshot.roundPlayerIds.length} ready</span></div>
    {snapshot.ready ? <p className="notice" role="status">You’re ready. Waiting for the remaining players.</p>
      : open ? <RoleCard footballer={snapshot.footballer ?? null} settings={snapshot.settings} online disabled={busy}
        onConfirm={() => { setOpen(false); void connection.act('game:ready', {}); }} />
      : <div className="panel privacy-panel">
        <p className="lede">Keep your screen private when you reveal your card.</p>
        <Button disabled={busy} onClick={() => setOpen(true)}><Eye size={18} aria-hidden /> Reveal role</Button>
      </div>}
  </Screen>;
}

function ClueTurn({ snapshot, receivedAt, connection, busy }: StageProps) {
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState(false);
  const mine = snapshot.turnPlayerId === snapshot.selfId;
  const player = snapshot.players.find(({ id }) => id === snapshot.turnPlayerId);
  return <Screen title={mine ? 'Your clue' : `${player?.name ?? 'Player'}’s clue`} label="Clues">
    <Timer snapshot={snapshot} receivedAt={receivedAt} />
    {mine ? <form className="panel field-panel" onSubmit={(event) => {
      event.preventDefault();
      const parsed = clueTextSchema.safeParse(text);
      if (parsed.success) void connection.act('game:clue', { text: parsed.data });
      else {
        setInvalid(true);
        event.currentTarget.querySelector('input')?.focus();
      }
    }} noValidate>
      <label className="field-label" htmlFor="online-clue">Clue</label>
      <input id="online-clue" value={text} maxLength={100} autoComplete="off" disabled={busy}
        aria-invalid={invalid} aria-describedby={invalid ? 'clue-error clue-help' : 'clue-help'}
        onChange={(event) => { setText(event.target.value); setInvalid(false); }} />
      <p className="microcopy" id="clue-help">Give one clue without naming the footballer.</p>
      {invalid && <p className="field-error" id="clue-error">Enter a clue of 1–100 characters or pass.</p>}
      <div className="action-row">
        <Button type="submit" disabled={busy}>Send clue <ArrowRight size={19} aria-hidden /></Button>
        <Button variant="secondary" disabled={busy} onClick={() => { void connection.act('game:clue', { text: null }); }}>Pass</Button>
      </div>
    </form> : <p className="lede">Waiting for the current player to give a clue or pass.</p>}
    <Clues snapshot={snapshot} />
  </Screen>;
}

function Results({ snapshot, connection, busy }: Omit<StageProps, 'receivedAt'>) {
  const { result } = snapshot;
  if (!result) return null;
  const { roster, points, votes, answer, winner, impostorId, reason } = result;
  const impostor = roster.find(({ id }) => id === impostorId)?.name;
  const totalById = new Map(snapshot.players.map(({ id, score }) => [id, score]));
  const pointsById = new Map(points.map(({ playerId, points }) => [playerId, points]));
  const names = new Map(roster.map(({ id, name }) => [id, name]));

  return <Screen title={winner === 'impostor' ? 'Impostor wins' : 'Innocents win'} label="Round result">
    <section className="panel result-banner" aria-label="Footballer and impostor">
      <Trophy size={29} aria-hidden />
      <div><p className="eyebrow">The footballer</p><h2>{answer}</h2><p>{impostor} was the impostor. {reasonText[reason]}</p></div>
    </section>
    <table className="score-table">
      <caption>Scoreboard</caption>
      <thead><tr><th scope="col">Player</th><th scope="col">Round</th><th scope="col">Total</th></tr></thead>
      <tbody>{roster.map(({ id, name }) => {
        const points = pointsById.get(id) ?? 0;
        return <tr key={id}><th scope="row">{name}</th><td>{points > 0 ? '+' : ''}{points}</td><td>{totalById.get(id) ?? 'Left'}</td></tr>;
      })}</tbody>
    </table>
    <section className="panel vote-breakdown">
      <h2>Votes</h2>
      <ul>{votes.map(({ playerId, targetId, submitted }) => <li key={playerId}>
        <span>{names.get(playerId)}</span><span>{targetId ? names.get(targetId) : submitted ? 'Abstained' : 'No vote'}</span>
      </li>)}</ul>
    </section>
    {snapshot.hostId === snapshot.selfId
      ? <Button disabled={busy} onClick={() => { void connection.act('game:rematch', {}); }}><RotateCcw size={19} aria-hidden /> Rematch</Button>
      : <p className="lede">Waiting for the host to start a rematch.</p>}
  </Screen>;
}

export function OnlineRound(props: StageProps) {
  const { snapshot, receivedAt, connection, busy } = props;
  const { phase } = snapshot;
  if (snapshot.role === null && phase !== 'RESULTS') return <Screen title="Round in progress" label="Online">
    <Timer snapshot={snapshot} receivedAt={receivedAt} />
    <p className="lede">You’ll join the next round.</p>
  </Screen>;

  switch (phase) {
    case 'REVEAL':
      return <Reveal {...props} />;
    case 'CLUES':
      return <ClueTurn {...props} key={snapshot.turnPlayerId} />;
    case 'DISCUSSION':
      return <Screen title="Discuss together" label="Discussion">
        <Timer snapshot={snapshot} receivedAt={receivedAt} />
        <p className="lede">Talk through the clues out loud or on a separate call. Voting opens when the timer ends.</p>
        <Clues snapshot={snapshot} />
      </Screen>;
    case 'VOTING':
      return <Screen title="Vote in secret" label="Voting">
        <div className="phase-timing"><Timer snapshot={snapshot} receivedAt={receivedAt} />
          <span className="microcopy" role="status">{snapshot.voteCount} of {snapshot.roundPlayerIds.length} voted</span></div>
        {snapshot.vote.submitted ? <p className="notice" role="status"><Check size={17} aria-hidden /> Vote submitted.</p>
          : <VoteForm players={snapshot.players.filter(({ id }) => snapshot.roundPlayerIds.includes(id))}
              voterId={snapshot.selfId} disabled={busy} onVote={(targetId) => { void connection.act('game:vote', { targetId }); }} />}
      </Screen>;
    case 'FINAL_GUESS':
      return <Screen title="Final guess" label="Online">
        <Timer snapshot={snapshot} receivedAt={receivedAt} />
        {snapshot.role === 'impostor' ? <GuessForm disabled={busy} onGuess={(text) => { void connection.act('game:guess', { text }); }} />
          : <p className="lede">The impostor has one chance to guess the footballer.</p>}
      </Screen>;
    case 'RESULTS':
      return <Results snapshot={snapshot} connection={connection} busy={busy} />;
    case 'LOBBY':
      return null;
  }
}
