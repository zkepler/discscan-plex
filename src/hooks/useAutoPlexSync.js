import { useEffect } from 'react';
import { loadConfig } from '@/lib/appSettings';
import { syncPlexLibrary } from '@/lib/plexSync';
import { runSync } from '@/lib/syncEvents';
import { clearSyncProgress, reportSyncProgress } from '@/lib/syncProgress';

// How stale the catalogue may get before the app quietly pulls Plex again.
const FRESH_MS = 10 * 60 * 1000;

let started = false;

// Titles added to any Plex library land in the collection on their own,
// without anyone reaching for the sync button.
export default function useAutoPlexSync() {
  useEffect(() => {
    if (started) return;
    started = true;

    const pull = async () => {
      const config = await loadConfig();
      if (!config?.plex_url) return;

      const last = config.last_sync ? new Date(config.last_sync).getTime() : 0;
      if (Date.now() - last < FRESH_MS) return;

      reportSyncProgress({ label: 'Checking Plex for new titles…' });
      try {
        await syncPlexLibrary(config, reportSyncProgress);
        await runSync();
      } finally {
        clearSyncProgress();
      }
    };

    // A server that is offline or slow should never interrupt the app.
    pull().catch(() => {});
  }, []);
}