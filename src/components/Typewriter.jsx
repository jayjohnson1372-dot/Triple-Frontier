import { useEffect, useState } from 'react';
import { typeCue } from '../audio.js';
import { reducedMotion } from '../fx.js';

/**
 * Text typed out a character at a time, with a key click every few characters. The untyped
 * rest keeps its space (hidden), so the layout never jumps.
 */
export default function Typewriter({ text, delay = 0, cps = 60 }) {
  const [n, setN] = useState(() => (reducedMotion() ? text.length : 0));
  useEffect(() => {
    if (reducedMotion()) return undefined;
    let i = 0;
    let timer;
    const start = setTimeout(() => {
      timer = setInterval(() => {
        i = Math.min(text.length, i + 1);
        setN(i);
        if (i % 2 === 0 && text[i - 1] !== ' ') typeCue();
        if (i >= text.length) clearInterval(timer);
      }, 1000 / cps);
    }, delay);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
    };
  }, [text]);
  return (
    <>
      {text.slice(0, n)}
      <span className="typewriter-rest" aria-hidden="true">{text.slice(n)}</span>
    </>
  );
}
