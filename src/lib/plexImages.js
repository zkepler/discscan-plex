import { posterUrl } from '@/lib/plex';

// The Plex connection poster paths are rendered against, kept from the last config load.
let config = null;

export function setPlexPosterConfig(next) {
  config = next || null;
}

export function hasDiscPoster(disc) {
  return Boolean(disc?.plex_thumb || disc?.cover_url);
}

// Artwork comes straight from Plex when the disc carries a Plex poster path,
// so no copy of it is ever stored in the app.
export function discPosterUrl(disc, width = 400) {
  if (!disc) return '';
  if (disc.plex_thumb && config?.plex_url) return posterUrl(config, disc.plex_thumb, width);
  return disc.cover_url || '';
}