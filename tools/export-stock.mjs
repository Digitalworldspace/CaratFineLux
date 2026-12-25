// Copies the public stock list from the Supabase "diamonds" table into data/diamonds-backup.csv.
// The portal reads Supabase first and uses this file only when Supabase cannot be reached.
// The daily read also counts as activity, so the free Supabase project is not paused.
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';

const OUT = 'data/diamonds-backup.csv';
const js = readFileSync('js/diamonds.js', 'utf8');
const url = process.env.STOCK_URL || (/url:\s*'(https:\/\/[^']+\.supabase\.co)'/.exec(js) || [])[1];
const key = (/key:\s*'(eyJ[^']+)'/.exec(js) || [])[1]; // the public anon key, read only
const table = (/table:\s*'([^']+)'/.exec(js) || [])[1] || 'diamonds';
const bucket = (/bucket:\s*'([^']+)'/.exec(js) || [])[1] || 'diamonds';
if (!url || !key) { console.log('No Supabase settings in js/diamonds.js, nothing to do.'); process.exit(0); }

const rows = [];
let total = -1;
for (let pages = 0; pages < 50; pages++) {
  const res = await fetch(`${url}/rest/v1/${table}?select=*&order=id.asc&limit=1000&offset=${rows.length}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: 'count=exact' }
  }).catch(err => ({ ok: false, status: err.cause && err.cause.code || err.message }));
  if (!res.ok) {
    console.error(`Supabase answered ${res.status}. The project may be paused: restore it in the Supabase dashboard. ${OUT} is left as it is.`);
    process.exit(1);
  }
  const m = /\/(\d+)\s*$/.exec(res.headers.get('content-range') || '');
  if (m) total = +m[1];
  const list = await res.json();
  rows.push(...list);
  if (!list.length || (total >= 0 ? rows.length >= total : list.length < 1000)) break;
}

if (!rows.length) {
  if (existsSync(OUT)) unlinkSync(OUT);
  console.log('The stock table is empty, so there is no backup file.');
  process.exit(0);
}

const skip = new Set(['id', 'created_at', 'updated_at', 'is_active', 'extra']);
const cols = [], more = [];
for (const o of rows) {
  for (const k of Object.keys(o)) if (!skip.has(k) && !cols.includes(k)) cols.push(k);
  if (o.extra && typeof o.extra === 'object') for (const k of Object.keys(o.extra)) if (!more.includes(k)) more.push(k);
}
const used = cols.filter(k => rows.some(o => o[k] !== null && o[k] !== ''));
const files = `${url.replace(/\/$/, '')}/storage/v1/object/public/${bucket}/`;
const esc = s => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const cell = (k, v) => {
  if (v == null) return '';
  let s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  if (/^(image_url|video_url|cert_url)$/.test(k) && s.trim() && !/^(https?:)?\/\//i.test(s.trim())) {
    s = files + s.trim().replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');
  }
  return esc(s);
};
const nice = k => { k = k.replace(/_/g, ' '); return k.charAt(0).toUpperCase() + k.slice(1); };
const lines = [[...used.map(nice), ...more].map(esc).join(',')];
for (const o of rows) lines.push([...used.map(k => cell(k, o[k])), ...more.map(k => cell('', o.extra ? o.extra[k] : null))].join(','));
writeFileSync(OUT, lines.join('\r\n') + '\r\n');
console.log(`${rows.length} stones written to ${OUT}.`);
