export type PillStatus =
  | 'leading'
  | 'outbid'
  | 'won'
  | 'ended'
  | 'upcoming'
  | 'demo'
  | 'claimed'
  | 'reserved';

const LABELS: Record<PillStatus, string> = {
  leading: 'Leading',
  outbid: 'Outbid',
  won: 'Won',
  ended: 'Ended',
  upcoming: 'Upcoming',
  demo: 'Demo',
  claimed: 'Claimed',
  reserved: 'Reserved',
};

interface StatusPillProps {
  status: PillStatus;
  // Override the default label, e.g. "Demo listing".
  label?: string;
  className?: string;
}

export default function StatusPill({ status, label, className }: StatusPillProps) {
  const classes = ['status-pill', `status-pill--${status}`, className].filter(Boolean).join(' ');
  return <span className={classes}>{label ?? LABELS[status]}</span>;
}
