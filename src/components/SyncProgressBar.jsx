import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getSyncProgress, subscribeSyncProgress } from '@/lib/syncProgress';

export default function SyncProgressBar() {
  const [progress, setProgress] = useState(getSyncProgress);

  useEffect(() => subscribeSyncProgress(setProgress), []);

  if (!progress) return null;

  const total = Number(progress.total) || 0;
  const done = Number(progress.done) || 0;
  const determinate = total > 0;
  const pct = determinate ? Math.min(100, Math.round((done / total) * 100)) : 0;
  const remaining = determinate ? Math.max(0, total - done) : 0;
  const unit = progress.unit || 'items';

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-3" role="status" aria-live="polite">
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="flex min-w-0 items-center gap-2">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
          <span className="truncate text-foreground">{progress.label || 'Syncing with Plex…'}</span>
        </span>
        <span className="shrink-0 tabular-nums text-muted-foreground">
          {determinate ? `${remaining.toLocaleString()} ${unit} left` : 'working…'}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
        <div
          className={cn(
            'h-full rounded-full bg-primary transition-all duration-500',
            determinate ? '' : 'w-1/3 animate-pulse'
          )}
          style={determinate ? { width: `${pct}%` } : undefined}
        />
      </div>
    </div>
  );
}