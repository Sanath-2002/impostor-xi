import { Clock3 } from 'lucide-react';
import { useEffect, useState } from 'react';

export function RoundTimer({ deadlineAt, serverNow, receivedAt }: {
  deadlineAt: number;
  serverNow?: number;
  receivedAt?: number;
}) {
  const readClock = () => ({ wall: Date.now(), monotonic: performance.now() });
  const [clock, setClock] = useState(readClock);
  useEffect(() => {
    const ticker = window.setInterval(() => setClock(readClock()), 250);
    return () => window.clearInterval(ticker);
  }, []);

  const now = serverNow !== undefined && receivedAt !== undefined
    ? serverNow + Math.max(0, clock.monotonic - receivedAt)
    : clock.wall;
  const seconds = Math.max(0, Math.ceil((deadlineAt - now) / 1000));
  const announcement = seconds <= 5 ? 'Five seconds or less' : seconds <= 10 ? 'Ten seconds or less' : '';
  return <div className={`timer ${seconds <= 5 ? 'timer--urgent' : ''}`}>
    <Clock3 size={20} aria-hidden />
    <span role="timer" aria-label="Time remaining" aria-live="off">{seconds}s</span>
    <span className="sr-only" role="status">{announcement}</span>
  </div>;
}
