import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');

createRoot(root).render(
  <StrictMode>
    <main className="mx-auto grid min-h-dvh max-w-6xl place-content-center gap-4 px-6 py-12 text-center">
      <h1 className="text-5xl font-black tracking-tight text-accent sm:text-7xl">Impostor XI</h1>
      <p className="text-lg text-muted">Trust nobody. Know your football.</p>
    </main>
  </StrictMode>,
);
