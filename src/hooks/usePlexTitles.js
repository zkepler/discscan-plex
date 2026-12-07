import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';

const PAGE_SIZE = 48;

// Every title synced from Plex (movies, 4K, TV shows and VHS), a page at a time.
export default function usePlexTitles(enabled, tick = 0) {
  const [items, setItems] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(!!enabled);
  const [more, setMore] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setItems([]);
      setHasMore(false);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);

    base44.entities.PlexMovie.filter({}, { sort: 'title', limit: PAGE_SIZE }).then((page) => {
      if (cancelled) return;
      setItems(page.items || []);
      setCursor(page.next_cursor || null);
      setHasMore(!!page.has_more);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [enabled, tick]);

  const loadMore = async () => {
    setMore(true);
    const page = await base44.entities.PlexMovie.filter({}, { sort: 'title', limit: PAGE_SIZE, cursor });
    setItems((prev) => {
      const seen = new Set(prev.map((movie) => movie.rating_key));
      return [...prev, ...(page.items || []).filter((movie) => !seen.has(movie.rating_key))];
    });
    setCursor(page.next_cursor || null);
    setHasMore(!!page.has_more);
    setMore(false);
  };

  return { items, loading, hasMore, more, loadMore };
}