import { useCallback, useEffect, useRef, useState } from 'react';
import './menu.css';

export default function Multiplayer({ mode, setMode }) {
  const host = useRef(null);
  const [board, setBoard] = useState(null);
  const [error, setError] = useState(false);
  const exit = useCallback(() => {
    const url = new URL(location.href);
    url.searchParams.delete('online');
    url.searchParams.delete('deckbuilder');
    history.replaceState(history.state, '', url);
    setMode('solo');
  }, [setMode]);

  useEffect(() => {
    let cancelled = false, dispose;
    import('./client/online.js').then(({ mountOnline }) => {
      if (!cancelled) dispose = mountOnline(host.current, exit, { builder: mode === 'builder', setBoard });
    }).catch(err => {
      if (cancelled) return;
      console.error('Multiplayer failed to load', err);
      setError(true);
    });
    return () => { cancelled = true; dispose?.(); };
  }, [mode, exit]);

  if (error) return (
    <div className="tf-loading" role="alert">
      Multiplayer could not load. Check your connection and try again.
      <button className="btn" onClick={exit}>Main menu</button>
    </div>
  );
  return <>{board}<div key="online-shell" className={board ? "tf-online tf-battle-overlay" : "tf-online"} tabIndex={-1} ref={host} aria-label="Multiplayer" /></>;
}
