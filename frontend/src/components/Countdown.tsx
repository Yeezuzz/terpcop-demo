import { useEffect, useRef, useState } from 'react';
import { formatRemaining } from '../format';

interface CountdownProps {
  // ISO date-time string.
  deadline: string;
  // Called once when the countdown reaches zero.
  onEnd?: () => void;
  className?: string;
}

// Ticks every second and shows "Ended" at zero. Not a live region: screen
// readers should not hear every tick. Announce state changes elsewhere.
export default function Countdown({ deadline, onEnd, className }: CountdownProps) {
  const deadlineMs = new Date(deadline).getTime();
  const [now, setNow] = useState(() => Date.now());
  const onEndRef = useRef(onEnd);
  const firedFor = useRef<number | null>(null);

  useEffect(() => {
    onEndRef.current = onEnd;
  }, [onEnd]);

  useEffect(() => {
    if (Date.now() >= deadlineMs) return undefined;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= deadlineMs) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deadlineMs]);

  const remaining = deadlineMs - now;
  const ended = remaining <= 0;

  useEffect(() => {
    if (ended && firedFor.current !== deadlineMs) {
      firedFor.current = deadlineMs;
      onEndRef.current?.();
    }
  }, [ended, deadlineMs]);

  const classes = ['countdown', ended ? 'countdown--ended' : '', className]
    .filter(Boolean)
    .join(' ');

  return (
    <time className={classes} dateTime={deadline}>
      {Number.isNaN(deadlineMs) ? 'Time TBD' : formatRemaining(remaining)}
    </time>
  );
}
