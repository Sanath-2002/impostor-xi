import { ArrowRight, Eye, EyeOff, Fingerprint, LockKeyhole, ShieldCheck, Target } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { guessTextSchema } from '@impostor/shared';
import type { Settings } from '@impostor/shared';
import { Button, Screen } from '../ui';
import { categoryNames, difficultyNames } from '../game-settings';
import type { Player } from './model';

export function PrivateTurn({ kind, playerName, progress, children }: {
  kind: 'Role reveal' | 'Private vote' | 'Final guess';
  playerName: string;
  progress?: string;
  children: (conceal: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const conceal = () => flushSync(() => setOpen(false));
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') conceal();
    };
    window.addEventListener('pagehide', conceal);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', conceal);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [open]);

  if (open) {
    return <Screen key="open" title={kind === 'Role reveal' ? 'Your role' : kind} label={playerName}>
      {children(() => setOpen(false))}
    </Screen>;
  }

  const action = kind === 'Role reveal' ? 'Reveal role' : kind === 'Private vote' ? 'Open ballot' : 'Open guess';
  return (
    <Screen key="covered" title={`Pass to ${playerName}`} label={progress ? `${kind} · ${progress}` : kind}>
      <div className="panel privacy-panel">
        <span className="privacy-icon"><LockKeyhole size={30} aria-hidden /></span>
        <p className="lede">Only {playerName} should look at the screen.</p>
        <Button onClick={() => setOpen(true)}><Eye size={18} aria-hidden /> {action}</Button>
      </div>
    </Screen>
  );
}

export function RoleCard({ footballer, settings, onConfirm, online = false, disabled = false }: {
  footballer: string | null;
  settings: Settings;
  onConfirm: () => void;
  online?: boolean;
  disabled?: boolean;
}) {
  const impostor = footballer === null;
  return <>
    <section className={`role-card ${impostor ? 'role-card--impostor' : ''}`} aria-label="Your private role">
      <span className="role-icon">{impostor ? <Fingerprint size={32} aria-hidden /> : <ShieldCheck size={32} aria-hidden />}</span>
      <p className="eyebrow">{impostor ? 'Impostor' : 'Innocent'}</p>
      <h2>{impostor ? 'Blend in' : footballer}</h2>
      <p>{impostor ? 'Pick up clues and work out the footballer.' : 'Give one clue without saying the footballer’s name.'}</p>
      <p className="role-pool">{categoryNames[settings.category]} · {difficultyNames[settings.difficulty]}</p>
    </section>
    <Button onClick={onConfirm} disabled={disabled}><EyeOff size={19} aria-hidden /> {online ? 'Hide and confirm' : 'Hide and pass'} <ArrowRight size={18} aria-hidden /></Button>
  </>;
}

export function VoteForm({ players, voterId, onVote, onConceal, disabled = false }: {
  players: readonly Player[];
  voterId: string;
  onVote: (targetId: string | null) => void;
  onConceal?: () => void;
  disabled?: boolean;
}) {
  const [selection, setSelection] = useState<string>();
  const choices = [...players.filter(({ id }) => id !== voterId), { id: 'abstain', name: 'Abstain' }];

  return <form className="stack" onSubmit={(event) => {
    event.preventDefault();
    if (selection) onVote(selection === 'abstain' ? null : selection);
  }}>
    <fieldset className="ballot" disabled={disabled}>
      <legend>Who is the impostor?</legend>
      {choices.map((choice) => (
        <label className="vote-choice" key={choice.id}>
          <input type="radio" name="vote" value={choice.id} checked={selection === choice.id} required
            aria-label={choice.id === 'abstain' ? 'Abstain from voting' : `Vote for ${choice.name}`}
            onChange={() => setSelection(choice.id)} />
          {choice.name}{choice.id === 'abstain' && <small className="microcopy">No vote</small>}
        </label>
      ))}
    </fieldset>
    <div className="action-row">
      <Button type="submit" disabled={disabled || selection === undefined}>Confirm vote <ArrowRight size={19} aria-hidden /></Button>
      {onConceal && <Button variant="quiet" onClick={onConceal}><EyeOff size={18} aria-hidden /> Hide ballot</Button>}
    </div>
  </form>;
}

export function GuessForm({ onGuess, onConceal, disabled = false }: {
  onGuess: (text: string) => void;
  onConceal?: () => void;
  disabled?: boolean;
}) {
  const [guess, setGuess] = useState('');
  const [invalid, setInvalid] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = guessTextSchema.safeParse(guess);
    if (parsed.success) onGuess(parsed.data);
    else {
      setInvalid(true);
      event.currentTarget.querySelector('input')?.focus();
    }
  }

  return <form className="stack" onSubmit={submit} noValidate>
    <p className="lede">You have one guess. A correct footballer name wins the round.</p>
    <label className="field-label" htmlFor="footballer-guess">Footballer name</label>
    <input id="footballer-guess" value={guess} maxLength={100} autoComplete="off" spellCheck={false} required disabled={disabled}
      aria-invalid={invalid} aria-describedby={invalid ? 'guess-error' : undefined}
      onChange={(event) => { setGuess(event.target.value); setInvalid(false); }} />
    {invalid && <p className="field-error" id="guess-error">Enter a footballer name.</p>}
    <div className="action-row">
      <Button type="submit" disabled={disabled}><Target size={18} aria-hidden /> Submit guess</Button>
      {onConceal && <Button variant="quiet" onClick={onConceal}><EyeOff size={18} aria-hidden /> Hide guess</Button>}
    </div>
  </form>;
}
