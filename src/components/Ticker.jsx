import { useEffect, useRef, useState } from 'react';
import { reducedMotion } from '../fx.js';

const easeOut = (k) => 1 - (1 - k) ** 3;

/**
 * A number that counts to its new value and flashes green (up) or red (down) when it
 * changes. Non-numbers (like the hidden enemy power "?") are shown as they are.
 * `data-value` always holds the real value, for tests.
 */
export default function Ticker({ value }) {
  const [shown, setShown] = useState(value);
  const ref = useRef(null);
  const prev = useRef(value);

  useEffect(() => {
    const from = prev.current;
    prev.current = value;
    if (typeof value !== 'number' || typeof from !== 'number' || from === value || reducedMotion()) {
      setShown(value);
      return undefined;
    }
    ref.current?.animate(
      [
        { transform: 'scale(1)', color: 'inherit' },
        { transform: 'scale(1.35)', color: value > from ? '#b9f28c' : '#ff8a73', offset: 0.3 },
        { transform: 'scale(1)', color: 'inherit' },
      ],
      { duration: 700, easing: 'ease-out' },
    );
    const duration = Math.min(650, 180 + 70 * Math.abs(value - from));
    const t0 = performance.now();
    let raf = 0;
    const tick = (now) => {
      const k = Math.min(1, (now - t0) / duration);
      setShown(Math.round(from + (value - from) * easeOut(k)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // Background tabs throttle animation frames: make sure the real value always lands.
    const done = setTimeout(() => setShown(value), duration + 60);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(done);
    };
  }, [value]);

  return <span ref={ref} className="ticker" data-value={value}>{shown}</span>;
}
