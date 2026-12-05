import { useEffect, useState } from 'react';

const key = 'impostor-xi-reduced-motion';

function storedMotion() {
  try { return localStorage.getItem(key) === 'true'; }
  catch { return false; }
}

export function useReducedMotion() {
  const [reducedMotion, setReducedMotion] = useState(storedMotion);

  useEffect(() => {
    document.documentElement.toggleAttribute('data-reduced-motion', reducedMotion);
    try { localStorage.setItem(key, String(reducedMotion)); }
    catch { /* The setting applies in this tab even if storage is unavailable. */ }
    return () => document.documentElement.removeAttribute('data-reduced-motion');
  }, [reducedMotion]);

  return [reducedMotion, setReducedMotion] as const;
}
