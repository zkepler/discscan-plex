export type PlexConnection = {
  uri: string;
  protocol: string;
  local: boolean;
  relay: boolean;
};

export type PlexServer = {
  name: string;
  machineId: string;
  owned: boolean;
  connections: PlexConnection[];
};

const RESOURCES_URL =
  'https://plex.tv/api/v2/resources?includeHttps=1&includeRelay=1&includeIPv6=1' +
  '&X-Plex-Client-Identifier=shelfmark-web&X-Plex-Product=Shelfmark';

function plexError(message: string, status: number) {
  const error: any = new Error(message);
  error.status = status;
  return error;
}

export function normalizeBaseUrl(url: string): string {
  const raw = String(url || '').trim();
  if (!raw) return '';
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withScheme.replace(/\/+$/, '');
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'metadata',
  'metadata.google.internal',
  'instance-data',
]);

const BLOCKED_HOST_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.home.arpa',
  '.lan',
  '.intranet',
  '.localdomain',
];

// Ranges that must never be reachable from a backend request: loopback, LAN,
// link-local (cloud metadata), CGNAT, multicast and reserved space.
const BLOCKED_V4: [number, number][] = [
  [0x00000000, 0x00ffffff],
  [0x0a000000, 0x0affffff],
  [0x64400000, 0x647fffff],
  [0x7f000000, 0x7fffffff],
  [0xa9fe0000, 0xa9feffff],
  [0xac100000, 0xac1fffff],
  [0xc0000000, 0xc00000ff],
  [0xc0a80000, 0xc0a8ffff],
  [0xc6120000, 0xc613ffff],
  [0xe0000000, 0xefffffff],
  [0xf0000000, 0xffffffff],
];

function ipv4ToInt(host: string): number | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = value * 256 + octet;
  }
  return value;
}

function isPublicV4Int(value: number): boolean {
  return !BLOCKED_V4.some(([low, high]) => value >= low && value <= high);
}

function isPublicIpv4(host: string): boolean {
  const value = ipv4ToInt(host);
  if (value === null) return false;
  return isPublicV4Int(value);
}

// Expands any IPv6 notation (compressed, or ending in a dotted quad such as
// ::ffff:10.0.0.1) into eight 16-bit groups. null means it is not valid IPv6,
// which callers treat as blocked.
function ipv6Words(raw: string): number[] | null {
  let text = raw;
  const dotted = text.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted) {
    const v4 = ipv4ToInt(dotted[1]);
    if (v4 === null) return null;
    // The dotted quad is rewritten as the two hex groups the URL parser would produce.
    text = `${text.slice(0, dotted.index)}${Math.floor(v4 / 65536).toString(16)}:${(
      v4 % 65536
    ).toString(16)}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (halves.length === 2 && fill < 1) return null;
  const groups = halves.length === 2 ? [...head, ...Array(fill).fill('0'), ...tail] : head;
  if (groups.length !== 8) return null;
  const words = groups.map((group) => (/^[0-9a-f]{1,4}$/.test(group) ? parseInt(group, 16) : NaN));
  return words.some((word) => Number.isNaN(word)) ? null : words;
}

// These prefixes carry an IPv4 address in the low 32 bits, so the request really
// reaches that IPv4 host: IPv4-mapped ::ffff:0:0/96, the deprecated compatible
// ::/96, NAT64 64:ff9b::/32 and 6to4 2002::/16. Each is judged as that address,
// in hex or dotted notation alike.
function embeddedIpv4(words: number[]): number | null {
  const zeros = (count: number) => words.slice(0, count).every((word) => word === 0);
  const low32 = words[6] * 65536 + words[7];
  if (zeros(5) && words[5] === 0xffff) return low32;
  if (zeros(6)) return low32;
  if (words[0] === 0x64 && words[1] === 0xff9b) return low32;
  if (words[0] === 0x2002) return words[1] * 65536 + words[2];
  return null;
}

function isPublicIpv6(host: string): boolean {
  const ip = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (!ip.includes(':')) return true;
  const words = ipv6Words(ip);
  if (!words) return false; // an unparseable IPv6 literal is refused, never waved through
  const v4 = embeddedIpv4(words);
  if (v4 !== null) return isPublicV4Int(v4);
  if (words[0] === 0) return false; // ::/8: unspecified, loopback and reserved
  if ((words[0] & 0xfe00) === 0xfc00) return false; // fc00::/7 unique local
  if ((words[0] & 0xffc0) === 0xfe80) return false; // fe80::/10 link local
  if ((words[0] & 0xffc0) === 0xfec0) return false; // fec0::/10 site local
  if ((words[0] & 0xff00) === 0xff00) return false; // ff00::/8 multicast
  return true;
}

function isBlockedHost(hostname: string): boolean {
  const host = String(hostname || '')
    .toLowerCase()
    .replace(/\.$/, '')
    .replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (BLOCKED_HOSTNAMES.has(host)) return true;
  if (BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;
  if (/^\d+$/.test(host)) return true; // bare integer is an alternative loopback notation
  if (ipv4ToInt(host) !== null) return !isPublicIpv4(host);
  if (host.includes(':')) return !isPublicIpv6(host);
  if (!host.includes('.')) return true; // single-label names only resolve internally
  return false;
}

function normalizeHost(hostname: string): string {
  return String(hostname || '')
    .toLowerCase()
    .replace(/\.$/, '')
    .replace(/^\[|\]$/g, '');
}

function isIpLiteral(host: string): boolean {
  return ipv4ToInt(host) !== null || host.includes(':');
}

function isPublicAddress(address: string): boolean {
  const value = String(address || '').replace(/^\[|\]$/g, '');
  if (!value) return false;
  return value.includes(':') ? isPublicIpv6(value) : isPublicIpv4(value);
}

// A public DNS-over-HTTPS lookup keeps hostname verification working where the
// runtime's own resolver is unavailable, so a name is never accepted unverified.
async function lookupViaDoh(host: string): Promise<string[]> {
  const addresses: string[] = [];
  for (const type of ['A', 'AAAA']) {
    try {
      const res = await fetch(
        `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`,
        { headers: { Accept: 'application/dns-json' }, signal: AbortSignal.timeout(6000) }
      );
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      for (const answer of Array.isArray(data?.Answer) ? data.Answer : []) {
        if (answer?.data) addresses.push(String(answer.data));
      }
    } catch {
      /* try the other record type */
    }
  }
  return addresses;
}

async function lookupAddresses(host: string): Promise<string[]> {
  const resolveDns = (globalThis as any).Deno?.resolveDns;
  if (typeof resolveDns === 'function') {
    const addresses: string[] = [];
    let usable = true;
    for (const type of ['A', 'AAAA']) {
      try {
        const found = await resolveDns.call((globalThis as any).Deno, host, type);
        if (Array.isArray(found)) addresses.push(...found.map((entry: any) => String(entry)));
      } catch (error: any) {
        const name = String(error?.name || '');
        if (name === 'NotFound' || String(error?.code || '') === 'NotFound') continue;
        usable = false; // resolver blocked or broken: verify through DoH instead
        break;
      }
    }
    if (usable && addresses.length) return addresses;
  }
  return lookupViaDoh(host);
}

// The answers are kept so the same addresses can be checked again after the
// request, which is what catches a name that flips to an internal address.
async function resolvePublicHost(hostname: string): Promise<string[] | null> {
  const host = normalizeHost(hostname);
  if (!host) return null;
  if (isIpLiteral(host)) return isPublicAddress(host) ? [host] : null;

  const addresses = await lookupAddresses(host);
  // Nothing verifiable is refused rather than waved through.
  if (!addresses.length) return null;
  if (!addresses.every(isPublicAddress)) return null;
  return addresses;
}

// Plex publishes HTTPS endpoints as IP-derived *.plex.direct names, so the
// embedded address must be public too — that name can never rebind to an
// internal address behind the certificate.
function plexDirectHostAllowed(hostname: string): boolean {
  const host = normalizeHost(hostname);
  if (!host.endsWith('.plex.direct')) return true;
  const embedded = host.slice(0, -'.plex.direct'.length).split('.')[0].replace(/-/g, '.');
  if (ipv4ToInt(embedded) === null) return true;
  return isPublicIpv4(embedded);
}

// Every outbound Plex request goes through this: only public http(s) hosts.
async function validateTarget(rawUrl: string): Promise<{ url: URL; addresses: string[] }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw plexError('That Plex address is not a valid URL.', 400);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw plexError('Only http and https Plex addresses are supported.', 400);
  }
  if (parsed.username || parsed.password) {
    throw plexError('That Plex address is not allowed.', 400);
  }
  if (isBlockedHost(parsed.hostname)) {
    throw plexError(
      'That Plex address points to a private or internal network, which is not supported.',
      400
    );
  }
  const addresses = await resolvePublicHost(parsed.hostname);
  if (!addresses || !plexDirectHostAllowed(parsed.hostname)) {
    throw plexError(
      'That Plex address points to a private or internal network, or could not be verified, which is not supported.',
      400
    );
  }
  return { url: parsed, addresses };
}

export async function assertFetchableUrl(rawUrl: string): Promise<URL> {
  return (await validateTarget(rawUrl)).url;
}

// Redirects are followed by hand so each hop is validated, never straight to an internal host.
export async function safeFetch(
  url: string,
  init: RequestInit = {},
  hops = 0
): Promise<Response> {
  const target = await validateTarget(url);
  const res = await fetch(target.url.toString(), { ...init, redirect: 'manual' });

  // fetch() resolves the name a second time, so the pinned answers are checked
  // again: a host that now points somewhere internal is never trusted. IP
  // literals are re-checked too, so any address the parser accepted once is
  // still public on the connection that actually happened.
  const after = await resolvePublicHost(target.url.hostname);
  if (!after || !after.some((address) => target.addresses.includes(address))) {
    try {
      await res.body?.cancel();
    } catch {
      // body already consumed/closed
    }
    throw plexError('That Plex address changed while connecting, which is not supported.', 400);
  }
  if (res.status >= 300 && res.status < 400 && hops < 2) {
    const location = res.headers.get('location');
    if (!location) return res;
    const next = new URL(location, url).toString();
    try {
      await res.body?.cancel();
    } catch {
      // body already consumed/closed
    }
    return safeFetch(next, init, hops + 1);
  }
  return res;
}

function protocolOf(connection: any): string {
  return (
    String(connection?.protocol || '').toLowerCase() ||
    (String(connection?.uri || '').startsWith('https') ? 'https' : 'http')
  );
}

// Ranked for a cloud caller: public https first, then Plex Relay, then anything else.
function remoteScore(connection: any): number {
  const protocol = protocolOf(connection);
  if (protocol === 'https' && !connection.local && !connection.relay) return 0;
  if (connection.relay) return 1;
  if (protocol === 'https' && !connection.local) return 2;
  if (protocol === 'https') return 3;
  if (!connection.local) return 4;
  return 5;
}

export async function listPlexServers(token: string): Promise<PlexServer[]> {
  const res = await fetch(RESOURCES_URL, {
    headers: { Accept: 'application/json', 'X-Plex-Token': token },
    signal: AbortSignal.timeout(20000),
  });

  if (res.status === 401) {
    throw plexError('Plex rejected that token. Check the value and try again.', 400);
  }
  if (!res.ok) {
    throw plexError(`Plex.tv responded with ${res.status}. Try again in a moment.`, 502);
  }

  const data = await res.json().catch(() => []);
  return (Array.isArray(data) ? data : [])
    .filter((resource: any) => String(resource?.provides || '').includes('server'))
    .map((resource: any) => ({
      name: resource.name || 'Plex server',
      machineId: resource.clientIdentifier || '',
      owned: Boolean(resource.owned),
      connections: (Array.isArray(resource.connections) ? resource.connections : [])
        .filter((connection: any) => connection?.uri)
        .map((connection: any) => ({
          uri: String(connection.uri),
          protocol: protocolOf(connection),
          local: Boolean(connection.local),
          relay: Boolean(connection.relay),
        })),
    }))
    .sort((a: PlexServer, b: PlexServer) => Number(b.owned) - Number(a.owned));
}

export function candidateUrls(servers: PlexServer[], requested?: string): string[] {
  const list: string[] = [];
  const add = (value: string) => {
    const normalized = normalizeBaseUrl(value);
    if (normalized && !list.includes(normalized)) list.push(normalized);
  };

  if (requested) add(requested);
  for (const server of servers) {
    const ordered = [...server.connections].sort((a, b) => remoteScore(a) - remoteScore(b));
    ordered.forEach((connection) => add(connection.uri));
  }
  return list.slice(0, 8);
}

async function reachable(baseUrl: string, token: string): Promise<boolean> {
  try {
    const res = await safeFetch(`${baseUrl}/identity?X-Plex-Token=${encodeURIComponent(token)}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
    return res.ok;
  } catch (error) {
    return false;
  }
}

export async function resolveReachable(servers: PlexServer[], token: string, requested?: string) {
  if (requested) {
    const base = normalizeBaseUrl(requested);
    if (base && (await reachable(base, token))) return base;
  }
  for (const base of candidateUrls(servers, '')) {
    if (await reachable(base, token)) return base;
  }
  return null;
}

// A large library on a slow or relayed server needs room to answer: every read
// now gets up to ten minutes before it is given up on.
const PLEX_READ_TIMEOUT_MS = 10 * 60 * 1000;

async function plexJson(baseUrl: string, token: string, path: string) {
  const sep = path.includes('?') ? '&' : '?';
  const res = await safeFetch(
    `${normalizeBaseUrl(baseUrl)}${path}${sep}X-Plex-Token=${encodeURIComponent(token)}`,
    { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(PLEX_READ_TIMEOUT_MS) }
  );

  if (res.status === 401) throw plexError('Plex rejected that token. Check the token value.', 400);
  if (!res.ok) throw plexError(`Plex responded with ${res.status}.`, 502);
  return res.json();
}

const FOUR_K = /^(4k|uhd|2160p?)$/i;

function kindFor(baseKind: string, resolution: string | null): string {
  if (baseKind !== 'movie') return baseKind;
  return FOUR_K.test(String(resolution || '')) ? '4k' : 'movie';
}

function is4kTitle(title: string): boolean {
  return /(^|\W)(4k|uhd|2160p?)(\W|$)/i.test(String(title || ''));
}

function isVhsTitle(title: string): boolean {
  return /(^|\W)(vhs|videotape|video tape)(\W|$)/i.test(String(title || ''));
}

// A Plex "Other" library, or one named for tapes, holds the VHS collection: it
// stays a category of its own rather than folding into the movies.
function sectionKind(type: string, title: string): string {
  if (type === 'show') return 'show';
  if (type === 'other' || isVhsTitle(title)) return 'vhs';
  return is4kTitle(title) ? '4k' : 'movie';
}

function progressFor(kind: string, item: any): number {
  if (kind === 'show') {
    const total = Number(item.leafCount || 0);
    const seen = Number(item.viewedLeafCount || 0);
    if (!total) return 0;
    return Math.min(100, Math.round((seen / total) * 100));
  }
  const duration = Number(item.duration || 0);
  const offset = Number(item.viewOffset || 0);
  if (!duration || !offset) return 0;
  return Math.min(100, Math.round((offset / duration) * 100));
}

function wantsSection(kind: string, wanted: Set<string> | null): boolean {
  if (!wanted) return true;
  if (kind === 'show') return wanted.has('show');
  if (kind === 'vhs') return wanted.has('vhs');
  return wanted.has('movie') || wanted.has('4k');
}

// A slow server can take well over a minute per section, so the section is read
// in pages: each request stays small enough to finish, and a huge library still
// arrives in full.
const PAGE_SIZE = 1000;
const MAX_PAGES = 40;

async function sectionItems(baseUrl: string, token: string, key: string, type?: number): Promise<any[]> {
  const items: any[] = [];
  let start = 0;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = await plexJson(
      baseUrl,
      token,
      `/library/sections/${key}/all?${type ? `type=${type}&` : ''}X-Plex-Container-Start=${start}&X-Plex-Container-Size=${PAGE_SIZE}`
    );
    const container = data?.MediaContainer;
    const batch = container?.Metadata || [];
    items.push(...batch);
    const total = Number(container?.totalSize ?? container?.size ?? 0);
    start += batch.length;
    if (!batch.length || !total || start >= total) break;
  }
  return items;
}

// Specials (season 0) are not a season of the show, so the count comes from the
// numbered seasons the server actually holds: show key -> highest season number.
async function regularSeasons(baseUrl: string, token: string, key: string) {
  const seasons = new Map<string, number[]>();
  const items = await sectionItems(baseUrl, token, key, 3);
  items.forEach((item: any) => {
    const show = String(item.parentRatingKey ?? '');
    const season = Number(item.index ?? 0);
    if (!show || !Number.isFinite(season) || season < 1) return;
    const list = seasons.get(show) || [];
    if (!list.includes(season)) seasons.set(show, [...list, season].sort((a, b) => a - b));
  });
  return seasons;
}

export async function fetchPlexMovies(baseUrl: string, token: string, kinds?: string[]) {
  const wanted = Array.isArray(kinds) && kinds.length ? new Set(kinds) : null;
  const sectionsData = await plexJson(baseUrl, token, '/library/sections');
  const dirs = sectionsData?.MediaContainer?.Directory || [];
  const allSections = dirs
    .filter((dir: any) => ['movie', 'show', 'other'].includes(dir.type))
    // The key is interpolated into the next request path, so only plain integers pass.
    .filter((dir: any) => /^\d+$/.test(String(dir.key ?? '')))
    .map((dir: any) => ({
      key: String(dir.key),
      title: dir.title || (dir.type === 'show' ? 'TV Shows' : 'Movies'),
      kind: sectionKind(dir.type, dir.title),
    }));
  const sections = allSections.filter((section: any) => wantsSection(section.kind, wanted));

  const byKey = new Map<string, any>();
  for (const section of sections) {
    const items = await sectionItems(baseUrl, token, section.key);
    // A show section's own season list, so specials never inflate the season count.
    const seasonCounts = section.kind === 'show' ? await regularSeasons(baseUrl, token, section.key) : null;
    items.forEach((item: any) => {
      if (!item?.ratingKey) return;
      const resolution = item.Media?.[0]?.videoResolution || null;
      const kind = kindFor(section.kind, resolution);
      if (wanted && !wanted.has(kind)) return;
      const plexSeasons = kind === 'show' ? seasonCounts?.get(String(item.ratingKey)) || null : null;
      byKey.set(String(item.ratingKey), {
        rating_key: String(item.ratingKey),
        title: item.title || 'Untitled',
        kind,
        year: item.year ? Number(item.year) : null,
        thumb: item.thumb || null,
        library: section.title,
        resolution,
        duration_ms: item.duration ? Number(item.duration) : null,
        added_at: item.addedAt ? Number(item.addedAt) : null,
        progress_pct: progressFor(kind, item),
        season_count:
          kind === 'show'
            ? plexSeasons?.length
              ? plexSeasons[plexSeasons.length - 1]
              : seasonCounts?.size
                ? null
                : Number(item.childCount || 0) || null
            : null,
        season_numbers: plexSeasons,
        last_viewed_at: item.lastViewedAt ? Number(item.lastViewedAt) * 1000 : null,
        view_count: Number(item.viewCount || 0),
      });
    });
  }

  return { sections, movies: [...byKey.values()] };
}