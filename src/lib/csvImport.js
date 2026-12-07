import { base44 } from '@/api/base44Client';
import { normalizeTitle } from '@/lib/matching';
import { writeWithRetry } from '@/lib/plexStore';

const CHUNK = 500;

const FORMAT_ALIASES = {
  dvd: 'DVD',
  bluray: 'Blu-ray',
  blu: 'Blu-ray',
  '4k': '4K UHD',
  '4kuhd': '4K UHD',
  uhd: '4K UHD',
  '4kultrahd': '4K UHD',
  vhs: 'VHS',
  laserdisc: 'LaserDisc',
  other: 'Other',
};

const COLUMNS = {
  title: 'title',
  name: 'title',
  upc: 'upc',
  barcode: 'upc',
  ean: 'upc',
  format: 'format',
  formats: 'format',
  year: 'year',
  location: 'location',
  shelf: 'location',
  note: 'notes',
  notes: 'notes',
  edition: 'edition',
  studio: 'studio',
  label: 'studio',
  distributor: 'studio',
  director: 'directors',
  directors: 'directors',
  genre: 'genres',
  genres: 'genres',
  rating: 'rating',
  cast: 'cast',
  plot: 'plot',
  synopsis: 'plot',
  runtime: 'runtime_minutes',
  runtimemin: 'runtime_minutes',
  runtimeminutes: 'runtime_minutes',
};

function detectDelimiter(line) {
  const counts = [
    [',', 0],
    [';', 0],
    ['\t', 0],
  ];
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted) {
      const hit = counts.find(([delimiter]) => delimiter === ch);
      if (hit) hit[1] += 1;
    }
  }
  return counts.sort((a, b) => b[1] - a[1])[0][0];
}

function splitRows(source, delimiter) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
      continue;
    }
    if (ch === delimiter) {
      row.push(field);
      field = '';
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      continue;
    }
    field += ch;
  }

  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

// Our own exports prefix risky text with an apostrophe so spreadsheets leave it inert.
function text(value) {
  return String(value ?? '')
    .trim()
    .replace(/^'(?=[=+\-@])/, '');
}

function toFormat(value) {
  const key = text(value).toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!key) return null;
  return FORMAT_ALIASES[key] || null;
}

function toList(value) {
  return text(value)
    .split(/[;|]/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function toNumber(value) {
  const number = Number(text(value).replace(/[^\d.]/g, ''));
  return Number.isFinite(number) && number > 0 ? Math.round(number) : null;
}

function toDisc(row) {
  const title = text(row.title);
  if (!title) return null;

  const disc = { title };
  const upc = text(row.upc).replace(/\D/g, '');
  if (upc) disc.upc = upc;

  const format = toFormat(row.format);
  if (format) disc.format = format;

  const year = toNumber(row.year);
  if (year) disc.year = year;

  const runtime = toNumber(row.runtime_minutes);
  if (runtime) disc.runtime_minutes = runtime;

  ['location', 'notes', 'edition', 'studio', 'rating', 'plot'].forEach((field) => {
    const value = text(row[field]);
    if (value) disc[field] = value;
  });

  ['directors', 'genres', 'cast'].forEach((field) => {
    const list = toList(row[field]);
    if (list.length) disc[field] = list;
  });

  return disc;
}

// Reads a spreadsheet export into discs, matching columns by their heading.
export function parseInventoryCsv(source) {
  const clean = String(source || '').replace(/^\uFEFF/, '');
  if (!clean.trim()) return [];

  const delimiter = detectDelimiter(clean.split(/\r?\n/)[0] || '');
  const [headings, ...body] = splitRows(clean, delimiter);
  const fields = headings.map(
    (heading) => COLUMNS[text(heading).toLowerCase().replace(/[^a-z0-9]/g, '')] || null
  );

  return body
    .map((cells) => {
      const row = {};
      cells.forEach((cell, index) => {
        const field = fields[index];
        if (!field) return;
        const value = text(cell);
        if (value) row[field] = value;
      });
      return toDisc(row);
    })
    .filter(Boolean);
}

// Rows match an existing disc by barcode, then by title and year; anything else is added.
export async function importInventory(rows, onProgress) {
  const existing = await base44.entities.Disc.list();
  const byUpc = new Map();
  const byKey = new Map();
  existing.forEach((disc) => {
    if (disc.upc) byUpc.set(String(disc.upc).replace(/\D/g, ''), disc);
    const key = `${normalizeTitle(disc.title)}|${disc.year || ''}`;
    if (!byKey.has(key)) byKey.set(key, disc);
  });

  const updates = [];
  const creates = [];

  rows.forEach((row) => {
    const upc = row.upc ? String(row.upc).replace(/\D/g, '') : '';
    const match =
      (upc ? byUpc.get(upc) : null) ||
      byKey.get(`${normalizeTitle(row.title)}|${row.year || ''}`) ||
      null;

    if (!match) {
      creates.push({ format: 'DVD', ...row });
      return;
    }

    const patch = {};
    Object.entries(row).forEach(([field, value]) => {
      const current = match[field];
      const same = Array.isArray(value)
        ? JSON.stringify(current || []) === JSON.stringify(value)
        : String(current ?? '') === String(value ?? '');
      if (!same) patch[field] = value;
    });
    if (Object.keys(patch).length) updates.push({ id: match.id, ...patch });
  });

  const total = updates.length + creates.length;
  let done = 0;

  for (let i = 0; i < updates.length; i += CHUNK) {
    const batch = updates.slice(i, i + CHUNK);
    await writeWithRetry(() => base44.entities.Disc.bulkUpdate(batch));
    done += batch.length;
    onProgress?.({ label: 'Updating your discs', done, total, unit: 'discs' });
  }

  for (let i = 0; i < creates.length; i += CHUNK) {
    const batch = creates.slice(i, i + CHUNK);
    await writeWithRetry(() => base44.entities.Disc.bulkCreate(batch));
    done += batch.length;
    onProgress?.({ label: 'Adding new discs', done, total, unit: 'discs' });
  }

  return { rows: rows.length, created: creates.length, updated: updates.length };
}