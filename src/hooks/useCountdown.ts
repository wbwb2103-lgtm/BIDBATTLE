import { useEffect, useRef, useState } from 'react';
import { getCountdownParts, type CountdownParts } from '../utils/formatters';

export function useCountdown(targetIso: string, onExpire?: () => void): CountdownParts {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const firedExpireRef = useRef(false);

  useEffect(() => {
    firedExpireRef.current = false;
    setNowMs(Date.now());
  }, [targetIso]);

  useEffect(() => {
    const targetMs = new Date(targetIso).getTime();
    if (Number.isNaN(targetMs)) return;

    const tick = () => {
      const current = Date.now();
      setNowMs(current);
      if (current >= targetMs && !firedExpireRef.current) {
        firedExpireRef.current = true;
        onExpire?.();
      }
    };

    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [targetIso, onExpire]);

  return getCountdownParts(targetIso, nowMs);
}
