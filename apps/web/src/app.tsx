import { Component, lazy, Suspense } from 'react';
import type { ReactNode } from 'react';
import { Home, Rules } from './home';
import { BackLink, Screen } from './ui';

const LocalGame = lazy(() => import('./local/local-game'));
const OnlinePage = lazy(() => import('./online/page'));

class GameBoundary extends Component<{ children: ReactNode; label: string }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="game-main">
      <Screen title={`${this.props.label} could not load`}>
        <p className="lede">Reload to download the game files again.</p>
        <div className="action-row">
          <button className="button button--primary" onClick={() => window.location.reload()}>Reload game</button>
          <BackLink />
        </div>
      </Screen>
    </main>;
  }
}

export function App() {
  const path = window.location.pathname.replace(/\/$/u, '') || '/';
  if (path === '/') return <Home />;
  if (path === '/rules') return <Rules />;
  if (path === '/local') {
    return <GameBoundary label="Pass & Play">
      <Suspense fallback={<main className="game-main"><p role="status" className="loading">Loading Pass &amp; Play…</p></main>}>
        <LocalGame />
      </Suspense>
    </GameBoundary>;
  }
  if (path === '/create' || path === '/join' || path === '/room') {
    return <GameBoundary label="Online play">
      <Suspense fallback={<main className="game-main"><p role="status" className="loading">Loading online play…</p></main>}>
        <OnlinePage mode={path === '/create' ? 'create' : path === '/join' ? 'join' : 'resume'} />
      </Suspense>
    </GameBoundary>;
  }
  return <main className="game-main"><Screen title="Page unavailable"><BackLink /></Screen></main>;
}
