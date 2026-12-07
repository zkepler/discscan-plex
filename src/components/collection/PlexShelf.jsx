import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { posterUrl } from '@/lib/plex';
import { kindStyle } from '@/lib/mediaStyles';
import { cn } from '@/lib/utils';
import PlexTitleDialog from '@/components/plex/PlexTitleDialog';

const KINDS = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: '4k', label: '4K' },
  { id: 'show', label: 'TV shows' },
  { id: 'vhs', label: 'VHS' },
];

const PAGE_SIZE = 48;

export default function PlexShelf({ config, ownedKeys = [], plexTotal = 0 }) {
  const [kind, setKind] = useState('all');
  const [items, setItems] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [selected, setSelected] = useState(null);
  const owned = new Set(ownedKeys);

  // Everything synced from Plex (movies, 4K, TV shows and VHS) sits on the collection page.
  useEffect(() => {
    if (!config?.plex_url) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);

    const load = async () => {
      const query = kind === 'all' ? {} : { kind };
      const page = await base44.entities.PlexMovie.filter(query, { sort: 'title', limit: PAGE_SIZE });
      if (cancelled) return;
      setItems(page.items || []);
      setCursor(page.next_cursor || null);
      setHasMore(!!page.has_more);
      setLoading(false);
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [config?.plex_url, kind]);

  const loadMore = async () => {
    setMore(true);
    const query = kind === 'all' ? {} : { kind };
    const page = await base44.entities.PlexMovie.filter(query, { sort: 'title', limit: PAGE_SIZE, cursor });
    setItems((prev) => {
      const seen = new Set(prev.map((movie) => movie.rating_key));
      return [...prev, ...(page.items || []).filter((movie) => !seen.has(movie.rating_key))];
    });
    setCursor(page.next_cursor || null);
    setHasMore(!!page.has_more);
    setMore(false);
  };

  if (!config?.plex_url) return null;

  return (
    <section className="mt-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.28em] text-muted-foreground">Synced from Plex</p>
          <h2 className="mt-1.5 font-display text-2xl text-foreground">Plex library</h2>
        </div>
        <Link
          to="/plex"
          className="flex items-center gap-1 text-xs uppercase tracking-widest text-primary hover:underline"
        >
          All {plexTotal} titles
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="mt-4 flex gap-1 overflow-x-auto rounded-full border border-border p-1">
        {KINDS.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => setKind(option.id)}
            className={cn(
              'select-none whitespace-nowrap rounded-full px-3 py-1.5 text-xs transition-colors',
              kind === option.id
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="aspect-[2/3] w-full rounded-lg" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Nothing synced from Plex in this category yet.
        </p>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {items.map((movie) => {
              const onShelf = owned.has(movie.rating_key);
              return (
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
                    <p
                      className={cn(
                        'truncate text-xs',
                        onShelf ? 'text-primary' : 'text-orange-400'
                      )}
                    >
                      {onShelf ? 'On your shelf' : 'Plex only'} · {movie.year || '—'}
                    </p>
                  </div>
                </button>
              );
            })}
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