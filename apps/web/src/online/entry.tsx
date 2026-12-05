import { ArrowRight, Wifi } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { defaultSettings, playerNameSchema, roomCodeSchema } from '@impostor/shared';
import { PoolFields, TimerFields } from '../game-settings';
import { Button, Screen } from '../ui';
import type { RoomConnection } from './connection';

export function EntryScreen({ mode, connection, status, error }: {
  mode: 'create' | 'join';
  connection: RoomConnection;
  status: 'setup' | 'connecting' | 'unavailable';
  error: string | null;
}) {
  const creating = mode === 'create';
  const busy = status === 'connecting';
  const [name, setName] = useState('');
  const [code, setCode] = useState(() => creating ? '' : (new URLSearchParams(window.location.search).get('code') ?? '').trim().toUpperCase().slice(0, 6));
  const [settings, setSettings] = useState(defaultSettings);
  const [invalid, setInvalid] = useState<'name' | 'code' | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const parsed = playerNameSchema.safeParse(name);
    const roomCode = roomCodeSchema.safeParse(code.trim());
    if (!parsed.success || (!creating && !roomCode.success)) {
      const field = parsed.success ? 'code' : 'name';
      setInvalid(field);
      event.currentTarget.querySelector<HTMLInputElement>(`[name="${field}"]`)?.focus();
      return;
    }
    setInvalid(null);
    if (creating) connection.open({ event: 'room:create', payload: { name: parsed.data, settings } });
    else if (roomCode.success) connection.open({ event: 'room:join', payload: { name: parsed.data, code: roomCode.data } });
  }

  return <Screen title={creating ? 'Create a room' : 'Join a room'} label="Online">
    <p className="lede">{creating ? 'Pick the rules, then share an invite for 3–12 players.' : 'Enter an invite code and the name your friends will see.'}</p>
    {busy && <p className="notice" role="status"><Wifi size={17} aria-hidden /> Connecting. The server may take about a minute to wake up.</p>}
    {error && <p className="field-error panel" role="alert">{error}</p>}
    <form className="setup-form" onSubmit={submit} noValidate>
      <fieldset className="panel field-panel" disabled={busy}>
        <legend>{creating ? 'Your player' : 'Your invite'}</legend>
        {!creating && <label className="field-label">Room code
          <input className="code-input" name="code" value={code} inputMode="text" maxLength={6} autoComplete="off" spellCheck={false} required
            onChange={(event) => { setCode(event.target.value.toUpperCase()); if (invalid === 'code') setInvalid(null); }}
            aria-invalid={invalid === 'code'} aria-describedby={invalid === 'code' ? 'code-error' : undefined} />
          {invalid === 'code' && <span className="field-error" id="code-error">Enter the six-character code from your invite.</span>}
        </label>}
        <label className="field-label">Player name
          <input name="name" value={name} maxLength={20} autoComplete="off" required
            onChange={(event) => { setName(event.target.value); if (invalid === 'name') setInvalid(null); }}
            aria-invalid={invalid === 'name'} aria-describedby={invalid === 'name' ? 'name-error' : undefined} />
          {invalid === 'name' && <span className="field-error" id="name-error">Enter a player name of 1–20 characters.</span>}
        </label>
      </fieldset>
      {creating && <fieldset className="panel field-panel" disabled={busy}>
        <legend>Round settings</legend>
        <PoolFields value={settings} onChange={setSettings} />
        <TimerFields value={settings} onChange={setSettings} online />
      </fieldset>}
      <div className="action-row">
        <Button type="submit" disabled={busy}>{busy ? 'Connecting…' : status === 'unavailable' ? 'Try again' : creating ? 'Create room' : 'Join room'}
          <ArrowRight size={19} aria-hidden />
        </Button>
        {busy && <Button variant="quiet" onClick={() => connection.cancelEntry()}>Cancel</Button>}
        {(busy || status === 'unavailable') && <a className="button button--secondary" href="/local">Pass &amp; Play</a>}
      </div>
    </form>
  </Screen>;
}
