// The physical format a Plex title implies, or null when Plex cannot tell us.
// A 4K library means a 4K UHD disc and a VHS library means a tape; anything else
// (a plain movie or TV library) could be DVD or Blu-ray, so we do not guess.
const KIND_FORMATS = {
  '4k': '4K UHD',
  vhs: 'VHS',
};

export const formatFromPlex = (movie) => KIND_FORMATS[movie?.kind] || null;

export const knowsFormat = (movie) => !!formatFromPlex(movie);