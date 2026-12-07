import { posterUrl } from '@/lib/plex';
import { kindStyle, seasonsLabel } from '@/lib/mediaStyles';

// A title Plex holds that has no physical copy on the shelf yet.
export default function PlexCard({ movie, config, onOpen, onEdit }) {
  const poster = movie.thumb ? posterUrl(config, movie.thumb, 300) : '';

  return (
    <div className="group relative select-none">
      <div className="relative aspect-[2/3] overflow-hidden rounded-lg border border-border bg-muted shadow-lg shadow-black/30">
        {poster ? (
          <img
            src={poster}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[linear-gradient(160deg,hsl(var(--muted)),hsl(var(--card)))]">
            <span className="font-display text-5xl text-muted-foreground/50">
              {(movie.title || '?').charAt(0)}
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={() => onOpen(movie)}
          aria-label={`Open ${movie.title}`}
          className="absolute inset-0 z-0"
        />

        <span className="absolute right-2 top-2 z-10 rounded-full bg-orange-500/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-white">
          {kindStyle(movie.kind).label}
        </span>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/90 via-black/50 to-transparent p-2.5 pt-12">
          <button
            type="button"
            onClick={() => onOpen(movie)}
            className="pointer-events-auto block w-full text-left"
          >
            <p className="line-clamp-2 text-sm font-medium leading-tight text-white">{movie.title}</p>
            <p className="mt-1 text-xs text-white/60">
              {[movie.year || null, seasonsLabel(movie.season_count)].filter(Boolean).join(' · ')}
            </p>
          </button>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-dashed border-border px-2 py-1">
        <span className="text-xs uppercase tracking-[0.12em] text-orange-400">Plex only</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onOpen(movie)}
            className="text-xs uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:text-primary"
          >
            Details
          </button>
          {onEdit ? (
            <button
              type="button"
              onClick={() => onEdit(movie)}
              aria-label={`Edit ${movie.title}`}
              className="text-xs uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:text-primary"
            >
              Edit
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}