import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { posterUrl } from '@/lib/plex';
import { kindStyle } from '@/lib/mediaStyles';
import PlexTitleDialog from '@/components/plex/PlexTitleDialog';

export default function PlexShelf({ config, ownedKeys = [], plexTotal = 0 }) {
  const [items, setItems] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [selected, setSelected] = useState(null);
  const ownedKey = ownedKeys.join(',');

  // Plex titles you do not own a copy of still belong on the collection page.
  useEffect(() => {
    if (!config?.plex_url) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    const owned = new Set(ownedKeys);
    const query = owned.size <= 200 ? { rating_key: { $nin: [...owned] } } : {};

    const load = async () => {
      const page = await base44.entities.PlexMovie.filter(query, { sort: 'title', limit: 48 });
      if (cancelled) return;
      setItems((page.items || []).filter((movie) => !owned.has(movie.rating_key)));
      setCursor(page.next_cursor || null);
      setHasMore(!!page.has_more);
      setLoading(false);
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [config?.plex_url, ownedKey]);

  const loadMore = async () => {
    setMore(true);
    const owned = new Set(ownedKeys);
    const page = await base44.entities.PlexMovie.filter({}, { sort: 'title', limit: 48, cursor });
    setItems((prev) => {
      const seen = new Set(prev.map((movie) => movie.rating_key));
      const extra = (page.items || []).filter(
        (movie) => !owned.has(movie.rating_key) && !seen.has(movie.rating_key)
      );
      return [...prev, ...extra];
    });
    setCursor(page.next_cursor || null);
    setHasMore(!!page.has_more);
    setMore(false);
  };

  if (!config?.plex_url) return null;

  return (
    <section className="mt-12">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.28em] text-muted-foreground">In your library</p>
          <h2 className="mt-1.5 font-display text-2xl text-foreground">Plex only</h2>
        </div>
        <Link
          to="/plex"
          className="flex items-center gap-1 text-xs uppercase tracking-widest text-primary hover:underline"
        >
          All {plexTotal} titles
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {loading ? (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="aspect-[2/3] w-full rounded-lg" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Everything in Plex is also on your shelf. Nice work.
        </p>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {items.map((movie) => (
              <button
                key={movie.rating_key}
                type="button"
                onClick={() => setSelected(movie)}
                className="group select-none overflow-hidden rounded-lg border border-border bg-card text-left transition-colors hover:border-primary/50"
              >
                <div className="relative aspect-[2/3] bg-muted">
                  {movie.thumb ? (
                    <img
                      src={posterUrl(config, movie.thumb, 200)}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                  <span className="absolute left-1.5 top-1.5 rounded-full border border-border/70 bg-background/85 px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-foreground backdrop-blur">
                    {kindStyle(movie.kind).label}
                  </span>
                </div>
                <div className="p-2">
                  <p className="truncate text-xs font-medium text-foreground group-hover:text-primary">
                    {movie.title}
                  </p>
                  <p className="truncate text-xs text-orange-400">In Plex · {movie.year || '—'}</p>
                </div>
              </button>
            ))}
          </div>

          {hasMore ? (
            <div className="mt-6 text-center">
              <Button variant="outline" onClick={loadMore} disabled={more}>
                {more ? 'Loading…' : 'Show more'}
              </Button>
            </div>
          ) : null}
        </>
      )}

      <PlexTitleDialog movie={selected} config={config} onClose={() => setSelected(null)} />
    </section>
  );
}