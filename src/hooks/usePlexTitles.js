import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';

const CHUNK = 500;

// Every title synced from Plex (movies, 4K, TV shows and VHS). The whole library is
// loaded, a page at a time, so the Collection can show and match all of it.
export default function usePlexTitles(enabled, tick = 0) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(!!enabled);

  useEffect(() => {
    if (!enabled) {
      setItems([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    (async () => {
      const rows = [];
      let cursor = null;
      do {
        const page = await base44.entities.PlexMovie.list({
          sort: 'title',
          limit: CHUNK,
          ...(cursor ? { cursor } : {}),
        });
        rows.push(...(page.items || []));
        cursor = page.next_cursor || null;
      } while (cursor && !cancelled);

      if (cancelled) return;
      setItems(rows);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [enabled, tick]);

  return { items, loading };
}