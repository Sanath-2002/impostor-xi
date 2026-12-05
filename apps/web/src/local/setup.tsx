import { ArrowRight, Plus, Timer, Trash2, Users } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  defaultSettings, MAX_PLAYERS, MIN_PLAYERS, normalizeName, playerNameSchema,
} from '@impostor/shared';
import type { Settings } from '@impostor/shared';
import { Button, Screen } from '../ui';
import { canSelect, PoolFields, TimerFields } from '../game-settings';
import type { Player } from './model';

function validateNames(names: readonly string[]) {
  const parsed = names.map((name) => playerNameSchema.safeParse(name));
  const keys = parsed.map((name) => name.success ? normalizeName(name.data) : null);
  return parsed.map((name, index) => {
    if (!name.success) return { value: null, error: 'Enter a valid name of 1–20 characters.' };
    if (keys.filter((key) => key === keys[index]).length > 1) {
      return { value: null, error: 'Choose a name different from the other players.' };
    }
    return { value: name.data, error: null };
  });
}

export function Setup({ onStart, wasReloaded }: {
  onStart: (players: readonly Player[], settings: Settings, timedVerbal: boolean) => void;
  wasReloaded: boolean;
}) {
  const [players, setPlayers] = useState(() => Array.from({ length: MIN_PLAYERS }, (_, index) => ({ id: `p${index + 1}`, name: '' })));
  const [settings, setSettings] = useState(defaultSettings);
  const [timedVerbal, setTimedVerbal] = useState(false);
  const [checked, setChecked] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const nextFocus = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!nextFocus.current) return;
    form.current?.querySelector<HTMLInputElement>('#player-' + nextFocus.current)?.focus();
    nextFocus.current = null;
  }, [players]);
  const validation = validateNames(players.map(({ name }) => name));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const invalid = validation.findIndex(({ error }) => error !== null);
    if (invalid !== -1) {
      setChecked(true);
      event.currentTarget.querySelector<HTMLInputElement>(`input[name="player-${players[invalid]!.id}"]`)?.focus();
      return;
    }
    if (!canSelect(settings.category, settings.difficulty)) return;
    onStart(players.map(({ id }, index) => ({ id, name: validation[index]!.value! })), settings, timedVerbal);
  }

  function addPlayer() {
    const highestId = Math.max(...players.map((player) => Number(player.id.slice(1))));
    const id = 'p' + (highestId + 1);
    nextFocus.current = id;
    setPlayers([...players, { id, name: '' }]);
  }

  function removePlayer(index: number) {
    nextFocus.current = (players[index + 1] ?? players[index - 1])?.id ?? null;
    setPlayers(players.filter((_, position) => position !== index));
  }

  return (
    <Screen title="Pass & Play" label="On one device">
      <p className="lede">Add 3–12 players, pick a pool, then pass the device around.</p>
      {wasReloaded && <p className="notice" role="status">The page was refreshed. Start a new game below.</p>}
      <form ref={form} className="setup-form" onSubmit={submit} noValidate>
        <fieldset className="panel field-panel">
          <legend><Users size={18} aria-hidden /> Players <span>{players.length}/{MAX_PLAYERS}</span></legend>
          <div className="players-grid">
            {players.map((player, index) => {
              const inputId = `player-${player.id}`;
              const error = checked ? validation[index]?.error : null;
              return <div className="player-field" key={player.id}>
                <label className="field-label" htmlFor={inputId}>Player {index + 1}</label>
                <div className="input-row">
                  <input id={inputId} name={inputId} value={player.name} maxLength={20} autoComplete="off"
                    required aria-invalid={Boolean(error)} aria-describedby={error ? `${inputId}-error` : undefined}
                    onChange={(event) => setPlayers(players.map((entry) => entry.id === player.id
                      ? { ...entry, name: event.target.value } : entry))} />
                  {players.length > MIN_PLAYERS && (
                    <Button variant="quiet" className="icon-button remove-player" aria-label={`Remove player ${index + 1}`}
                      onClick={() => removePlayer(index)}>
                      <Trash2 size={17} aria-hidden />
                    </Button>
                  )}
                </div>
                {error && <p className="field-error" id={`${inputId}-error`}>{error}</p>}
              </div>;
            })}
          </div>
          <Button variant="secondary" className="add-player" disabled={players.length >= MAX_PLAYERS} onClick={addPlayer}>
            <Plus size={18} aria-hidden /> Add player
          </Button>
        </fieldset>

        <fieldset className="panel field-panel">
          <legend>Round settings</legend>
          <PoolFields value={settings} onChange={setSettings} />
          <p id="pool-help" className="microcopy">A pool needs at least 10 footballers.</p>
          <label className="checkbox-row">
            <input type="checkbox" checked={timedVerbal} onChange={(event) => setTimedVerbal(event.target.checked)} />
            <span><span className="option-title"><Timer size={17} aria-hidden /> Timed clues and discussion</span>
              <small>Private turns are always untimed.</small></span>
          </label>
          {timedVerbal && <TimerFields value={settings} onChange={setSettings} />}
        </fieldset>

        <div className="submit-area">
          <Button type="submit">Start round <ArrowRight size={20} aria-hidden /></Button>
          <p className="microcopy">Refreshing this page resets the game and its scores.</p>
        </div>
      </form>
    </Screen>
  );
}
