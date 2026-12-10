import { Clock } from 'lucide-react';
import { useCountdown } from '../../hooks/useCountdown';

interface CountdownTimerProps {
  startTime: string;
  endTime: string;
  status: string;
  compact?: boolean;
  onExpire?: () => void;
}

export function CountdownTimer({
  startTime,
  endTime,
  status,
  compact = false,
  onExpire,
}: CountdownTimerProps) {
  const now = Date.now();
  const startsInFuture = new Date(startTime).getTime() > now && status === 'scheduled';
  const target = startsInFuture ? startTime : endTime;
  const parts = useCountdown(target, startsInFuture ? undefined : onExpire);

  if (status === 'cancelled') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--status-danger-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--status-danger)]">
        Cancelled
      </span>
    );
  }

  if (status === 'ended' || (!startsInFuture && parts.isExpired)) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-elevated)] px-2.5 py-1 text-xs font-semibold text-[var(--text-secondary)]">
        Ended
      </span>
    );
  }

  const formatted = parts.days > 0
    ? `${parts.days}d ${String(parts.hours).padStart(2, '0')}h ${String(parts.minutes).padStart(2, '0')}m`
    : `${String(parts.hours).padStart(2, '0')}h ${String(parts.minutes).padStart(2, '0')}m ${String(parts.seconds).padStart(2, '0')}s`;

  if (startsInFuture) {
    return (
      <span className="tabular-nums inline-flex items-center gap-1.5 rounded-full bg-blue-500/15 px-2.5 py-1 text-xs font-semibold text-[var(--brand-blue)]">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        {compact ? `Starts ${formatted}` : `Starts in ${formatted}`}
      </span>
    );
  }

  return (
    <span
      className={`tabular-nums inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
        parts.isUrgent
          ? 'bg-[var(--status-danger-bg)] text-[var(--status-danger)]'
          : 'bg-[var(--brand-gold-soft)] text-[var(--brand-gold)]'
      }`}
    >
      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
      {compact ? formatted : `${formatted} left`}
    </span>
  );
}
