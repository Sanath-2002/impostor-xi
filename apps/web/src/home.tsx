import { ArrowRight, BookOpen, ShieldQuestionMark, Users } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { BackLink, Screen, Wordmark } from './ui';

function PitchArt() {
  return (
    <div className="pitch-art" aria-hidden="true">
      <svg className="pitch-lines" viewBox="0 0 440 310" fill="none">
        <rect x="10" y="10" width="420" height="290" rx="4" />
        <path d="M220 10v290M10 66h65v178H10m420-178h-65v178h65M10 114h30v82H10m420-82h-30v82h30" />
        <circle cx="220" cy="155" r="46" />
        <circle cx="220" cy="155" r="3" className="pitch-spot" />
        <circle cx="104" cy="155" r="3" className="pitch-spot" />
        <circle cx="336" cy="155" r="3" className="pitch-spot" />
        <path className="pitch-run" d="M104 155c46-67 96-77 145-56m32 13c22 10 36 25 55 43" />
      </svg>
      <div className="art-card art-card--back"><span /></div>
      <div className="art-card art-card--front">
        <div className="art-card-inner"><ShieldQuestionMark size={72} strokeWidth={1.25} /><span>XI</span></div>
      </div>
    </div>
  );
}

export function Home({ roomNotice }: { roomNotice?: string } = {}) {
  const notice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (roomNotice) notice.current?.focus();
  }, [roomNotice]);

  return (
    <div className="home-shell">
      <header className="site-header">
        <Wordmark />
        <a className="button button--quiet rules-shortcut" href="/rules"><BookOpen size={17} aria-hidden /> How to Play</a>
      </header>
      <main className="hero">
        <div className="hero-content">
          {roomNotice && <p ref={notice} className="notice home-notice" role="alert" tabIndex={-1}>{roomNotice}</p>}
          <h1>Impostor <span>XI</span></h1>
          <p className="hero-tagline">Trust nobody. Know your football.</p>
          <p className="hero-description">Everyone gets the same footballer except the impostor. Give a clue, spot the bluff, then vote.</p>
          <div className="hero-actions">
            <a className="button button--primary" href="/create">Create room <ArrowRight size={20} aria-hidden /></a>
            <a className="button button--secondary" href="/join">Join room</a>
          </div>
          <a className="device-link" href="/local"><Users size={18} aria-hidden /> Pass &amp; Play <span>One device</span></a>
        </div>
        <PitchArt />
      </main>
    </div>
  );
}

export const ruleSteps = [
  { title: 'See your role', text: 'Pass the device around. Everyone except the impostor sees the same footballer. Hide your card before you hand it over.' },
  { title: 'Give a clue', text: 'Take turns saying one clue aloud without naming the footballer. The impostor gives a clue too. Then discuss as a group.' },
  { title: 'Vote in private', text: 'Pick someone else or abstain. A tie, no votes, or the most votes for an innocent gives the impostor the win.' },
  { title: 'One last guess', text: 'If only the impostor gets the most votes, they get one guess. A correct name wins the round for the impostor.' },
];

export function RuleList({ online = false }: { online?: boolean } = {}) {
  return <ol className="rules-list">
    {ruleSteps.map(({ title, text }, index) => {
      const detail = online && index === 0 ? 'Open your own role card in the room. Everyone except the impostor sees the same footballer.'
        : online && index === 1 ? 'Submit one short clue on your turn without naming the footballer. Then discuss aloud or on a separate call.'
        : text;
      return <li key={title}><strong>{title}</strong><p>{detail}</p></li>;
    })}
  </ol>;
}

export function Rules() {
  return (
    <div className="game-shell">
      <header className="site-header"><Wordmark /><BackLink /></header>
      <main className="game-main">
        <Screen title="How to Play">
          <p className="lede">Find the impostor before they work out who everyone is talking about.</p>
          <RuleList online />
          <p className="panel scoring-note">The impostor earns <strong>2 points</strong> for a win. Each innocent earns <strong>1 point</strong> if their team wins.</p>
          <div className="action-row">
            <a className="button button--primary" href="/create">Create room <ArrowRight size={20} aria-hidden /></a>
            <a className="button button--secondary" href="/local">Pass &amp; Play</a>
          </div>
        </Screen>
      </main>
    </div>
  );
}
