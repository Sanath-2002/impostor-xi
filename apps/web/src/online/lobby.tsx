import { ArrowRight, Copy, Crown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PrivateSnapshot, Settings } from '@impostor/shared';
import { MIN_PLAYERS } from '@impostor/shared';
import { categoryNames, difficultyNames, PoolFields, TimerFields } from '../game-settings';
import { Button, Screen } from '../ui';
import type { RoomConnection } from './connection';

function Invite({ code }: { code: string }) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const manualLink = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (copyStatus === 'manual') manualLink.current?.focus();
  }, [copyStatus]);

  const link = new URL('/join', window.location.origin);
  link.searchParams.set('code', code);

  async function copy() {
    try {
      await navigator.clipboard.writeText(link.href);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('manual');
    }
  }

  return <section className="panel invite-panel" aria-label="Room invite">
    <div className="invite-row">
      <div><p className="eyebrow">Room code</p><p className="room-code">{code}</p></div>
      <Button variant="secondary" onClick={() => { void copy(); }}><Copy size={18} aria-hidden /> Copy invite link</Button>
    </div>
    {copyStatus === 'copied' && <p className="microcopy" role="status">Invite link copied.</p>}
    {copyStatus === 'manual' && <div className="field-label">
      <label htmlFor="invite-link">Invite link</label>
      <input ref={manualLink} id="invite-link" aria-describedby="invite-help" readOnly value={link.href}
        onFocus={(event) => event.currentTarget.select()} />
      <p id="invite-help" className="microcopy">Select and copy this link to invite friends.</p>
    </div>}
  </section>;
}

function HostControls({ saved, connection, busy, connected }: {
  saved: Settings; connection: RoomConnection; busy: boolean; connected: number;
}) {
  const [draft, setDraft] = useState(saved);
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  return <div className="stack">
    <div className="submit-area">
      <Button disabled={busy || changed || connected < MIN_PLAYERS} onClick={() => { void connection.act('game:start', {}); }}>
        Start round <ArrowRight size={19} aria-hidden />
      </Button>
      {connected < MIN_PLAYERS && <p className="microcopy">At least 3 connected players are needed.</p>}
      {changed && <p className="microcopy">Save settings to start.</p>}
    </div>
    <form className="setup-form" onSubmit={(event) => { event.preventDefault(); void connection.act('room:settings', { settings: draft }); }}>
      <fieldset className="panel field-panel" disabled={busy}>
        <legend>Round settings</legend>
        <PoolFields value={draft} onChange={setDraft} />
        <TimerFields value={draft} onChange={setDraft} online />
        {changed && <Button variant="secondary" type="submit">Save settings</Button>}
      </fieldset>
    </form>
  </div>;
}

export function OnlineLobby({ snapshot, connection, busy }: {
  snapshot: PrivateSnapshot; connection: RoomConnection; busy: boolean;
}) {
  const connected = snapshot.players.filter((player) => player.connected).length;
  const host = snapshot.hostId === snapshot.selfId;
  const { settings } = snapshot;

  return <Screen title="Room lobby" label="Online">
    {snapshot.abortReason && <p className="notice" role="status">
      {snapshot.abortReason === 'PLAYER_LEFT' ? 'The last round ended when a player left.' : 'The last round reached its time limit.'} No points were awarded.
    </p>}
    <Invite code={snapshot.code} />
    <section className="panel player-list" aria-label="Room players">
      <h2>Players <span>{connected} connected</span></h2>
      <ul>{snapshot.players.map((player) => <li key={player.id}>
        <span>{player.name}{player.id === snapshot.selfId && <small> You</small>}</span>
        <div className="player-badges">
          {player.id === snapshot.hostId && <span className="tag"><Crown size={15} aria-hidden /> Host</span>}
          {!player.connected && <span className="tag tag--muted">Disconnected</span>}
        </div>
      </li>)}</ul>
    </section>
    {host
      ? <HostControls key={JSON.stringify(settings)} saved={settings} connection={connection} busy={busy} connected={connected} />
      : <section className="panel settings-summary" aria-label="Round settings">
        <p className="eyebrow">Round settings</p>
        <h2>{categoryNames[settings.category]} · {difficultyNames[settings.difficulty]}</h2>
        <p className="microcopy">Clues {settings.clueSeconds}s · Discussion {settings.discussionSeconds}s · Vote {settings.voteSeconds}s · Guess {settings.guessSeconds}s</p>
        <p>Waiting for the host to start.</p>
      </section>}
  </Screen>;
}
