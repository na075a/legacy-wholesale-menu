// =====================================================================
//  fetch_inventory.js  —  the "inventory robot"
//
//  What it does, in plain English:
//    1. Logs in to Nabis once for each Legacy brand (one API key per brand).
//    2. Downloads that brand's current inventory (SKUs, batches, units
//       available, units incoming, list price, THC %).
//    3. Saves everything into ONE file: data/inventory.json
//    4. The website (index.html) reads that file every time someone opens it.
//
//  If one brand fails (bad key, Nabis hiccup), the robot KEEPS that brand's
//  last good data so the menu never goes blank, and notes the error.
//
//  You never need to put API keys in this file. They are stored as
//  GitHub "secrets" and handed to the robot when it runs.
// =====================================================================

const fs = require('fs');
const path = require('path');

// ---- Brands: id (used by the website), display name, and which secret holds its key.
// The secret numbers match the ones already used in the Legacy-Sales-Portal repo.
const BRANDS = [
  { id: 'microbar',    name: 'Micro Bar',   secret: 'NABIS_API_KEY_1' },
  { id: 'coastal-sun', name: 'Coastal Sun', secret: 'NABIS_API_KEY_2' },
  { id: 'heady-heads', name: 'Heady Heads', secret: 'NABIS_API_KEY_3' },
  { id: 'delighted',   name: 'Delighted',   secret: 'NABIS_API_KEY_5' },
];

const BASE = 'https://platform-api.nabis.pro/v2';

// Nabis's inventory address. If the first sync log says none of these worked,
// set a GitHub "variable" called NABIS_INVENTORY_PATH to the right one (e.g. /inventory).
const CANDIDATE_PATHS = process.env.NABIS_INVENTORY_PATH
  ? [process.env.NABIS_INVENTORY_PATH]
  : ['/inventory', '/inventories', '/inventory-items', '/skus', '/products'];

const PAGE_SIZE = 500;     // Nabis max
const SPACING_MS = 4500;   // Nabis allows ~15 requests/minute
const MAX_PAGES = 40;
const OUT = path.join(__dirname, 'data', 'inventory.json');
const INSPECT = process.argv.includes('--inspect') || process.env.INSPECT === '1';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastCall = 0;

async function call(url, key, attempt = 1) {
  const wait = lastCall + SPACING_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();
  const res = await fetch(url, { headers: { 'x-nabis-access-token': key, accept: 'application/json' } });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  if (res.status === 429 && attempt < 3) {           // too many requests: wait a minute, try again
    console.log('   Nabis asked us to slow down — waiting 60s…');
    await sleep(60000);
    return call(url, key, attempt + 1);
  }
  return { ok: res.ok, status: res.status, body };
}

// Find the list of records inside whatever shape Nabis returns.
function rowsOf(body) {
  if (Array.isArray(body)) return body;
  if (!body || typeof body !== 'object') return [];
  for (const k of ['data', 'items', 'results', 'inventory', 'inventories', 'inventoryItems', 'skus', 'products', 'records']) {
    const v = body[k];
    if (Array.isArray(v)) return v;
    if (v && typeof v === 'object') { const r = rowsOf(v); if (r.length) return r; }
  }
  return [];
}

async function fetchAllRows(key) {
  let lastErr = '';
  for (const p of CANDIDATE_PATHS) {
    const rows = [];
    let page = 0;
    const first = await call(`${BASE}${p}?page=0&limit=${PAGE_SIZE}`, key);
    if (first.status === 401 || first.status === 403) throw new Error(`Nabis rejected this API key (HTTP ${first.status})`);
    if (!first.ok) { lastErr = `${p} → HTTP ${first.status}`; continue; }
    let body = first.body;
    while (true) {
      const batch = rowsOf(body);
      rows.push(...batch);
      const more = body && typeof body === 'object' && 'nextPage' in body ? !!body.nextPage : batch.length >= PAGE_SIZE;
      page++;
      if (!more || page >= MAX_PAGES) break;
      const next = await call(`${BASE}${p}?page=${page}&limit=${PAGE_SIZE}`, key);
      if (!next.ok) throw new Error(`${p} page ${page} → HTTP ${next.status}`);
      body = next.body;
    }
    console.log(`   Used Nabis address ${p} — ${rows.length} rows`);
    return rows;
  }
  throw new Error(`No inventory address worked (${lastErr}). Set NABIS_INVENTORY_PATH.`);
}

// ---- Helpers to read a field even if Nabis names it slightly differently.
function get(o, dotted) { return dotted.split('.').reduce((v, k) => (v == null ? v : v[k]), o); }
function pick(o, keys) { for (const k of keys) { const v = get(o, k); if (v !== undefined && v !== null && v !== '') return v; } return undefined; }
const str = (v) => (v == null ? '' : String(v)).trim();
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };

function strainLabel(raw) {
  const s = str(raw).toUpperCase();
  if (!s) return '';
  if (s.includes('INDICA')) return 'Indica';
  if (s.includes('SATIVA')) return 'Sativa';
  if (s.includes('HYBRID')) return 'Hybrid';
  if (s.includes('CBD')) return 'CBD';
  return s.charAt(0) + s.slice(1).toLowerCase();
}

// Turn raw Nabis rows into one tidy record per SKU, with its batches inside.
function normalize(rows) {
  const map = new Map();
  for (const r of rows) {
    const rawCode = pick(r, ['skuCode', 'sku.code', 'sku.skuCode', 'skuId', 'sku']);
    const code = typeof rawCode === 'object' ? '' : str(rawCode);
    if (!code) continue;
    let s = map.get(code);
    if (!s) {
      s = {
        skuCode: code,
        name: str(pick(r, ['displayName', 'name', 'skuName', 'sku.displayName', 'sku.name', 'productName'])) || code,
        category: str(pick(r, ['category', 'sku.category', 'inventoryCategory', 'inventoryClass', 'productCategory'])) || 'Other',
        strainType: strainLabel(pick(r, ['strainEffect', 'strainType', 'sku.strainType', 'strain.type'])),
        strainName: str(pick(r, ['strainName', 'strain.name', 'sku.strainName'])),
        casePackSize: num(pick(r, ['casePackSize', 'caseSize', 'unitsPerCase', 'sku.casePackSize'])),
        listPrice: num(pick(r, ['listPrice', 'wholesalePrice', 'pricePerUnit', 'sku.pricePerUnit', 'sku.listPrice', 'price'])),
        active: pick(r, ['active', 'isActive', 'sku.isActive']) !== false,
        isSample: pick(r, ['isSample', 'sku.isSample']) === true,
        availableUnits: 0,
        incomingUnits: 0,
        batches: [],
      };
      map.set(code, s);
    }
    const nested = pick(r, ['batchDetails', 'batches', 'inventoryItems']);
    const batchRows = Array.isArray(nested) && nested.length ? nested : [r];
    for (const b of batchRows) {
      const avail = num(pick(b, ['availableUnits', 'available', 'quantityAvailable', 'availableQuantity', 'allocatableUnits'])) || 0;
      const inc = num(pick(b, ['incomingUnits', 'incoming', 'quantityIncoming', 'incomingQuantity'])) || 0;
      if (avail <= 0 && inc <= 0) continue;
      s.batches.push({
        batchCode: str(pick(b, ['batchCode', 'batch.code', 'batchNumber', 'batch.batchCode'])),
        thc: num(pick(b, ['thcPercentage', 'thc', 'batch.thcPercentage', 'thcPercent'])),
        availableUnits: avail,
        incomingUnits: inc,
      });
      s.availableUnits += avail;
      s.incomingUnits += inc;
    }
  }
  return [...map.values()];
}

function describeKeys(o, prefix = '', depth = 0) {
  if (!o || typeof o !== 'object' || depth > 2) return [];
  const out = [];
  for (const [k, v] of Object.entries(o)) {
    const name = prefix + k;
    if (Array.isArray(v)) { out.push(`${name}[]`); if (v[0] && typeof v[0] === 'object') out.push(...describeKeys(v[0], name + '[].', depth + 1)); }
    else if (v && typeof v === 'object') out.push(...describeKeys(v, name + '.', depth + 1));
    else out.push(`${name} (${typeof v})`);
  }
  return out;
}

(async () => {
  let previous = { brands: {} };
  try { previous = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch {}
  if (previous.sample) previous = { brands: {} }; // never carry sample data forward

  const out = { generatedAt: new Date().toISOString(), brands: {} };
  let failures = 0;

  for (const brand of BRANDS) {
    console.log(`\n▶ ${brand.name}`);
    const key = process.env[brand.secret];
    const prev = previous.brands?.[brand.id];
    if (!key) {
      console.log(`   No key found in secret ${brand.secret} — skipping`);
      out.brands[brand.id] = { name: brand.name, status: 'no-key', syncedAt: prev?.syncedAt || null, error: `Secret ${brand.secret} is not set`, skus: prev?.skus || [] };
      failures++;
      continue;
    }
    try {
      const rows = await fetchAllRows(key);
      if (INSPECT && rows[0]) console.log('   Field names Nabis sent:\n   ' + describeKeys(rows[0]).join('\n   '));
      const skus = normalize(rows);
      console.log(`   ${skus.length} SKUs with stock or incoming units`);
      out.brands[brand.id] = { name: brand.name, status: 'ok', syncedAt: new Date().toISOString(), error: null, skus };
    } catch (e) {
      console.log(`   ✖ ${e.message} — keeping last good data`);
      out.brands[brand.id] = { name: brand.name, status: 'error', syncedAt: prev?.syncedAt || null, error: e.message, skus: prev?.skus || [] };
      failures++;
    }
  }

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
  console.log(`\nSaved ${OUT}`);
  if (failures === BRANDS.length) { console.log('Every brand failed — marking this run as failed.'); process.exit(1); }
})();
