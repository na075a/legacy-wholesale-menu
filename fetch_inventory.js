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

// Nabis API v3 (v2 stopped updating on Dec 5, 2026).
const BASE = 'https://customer-api.nabis.pro/v3';

// Only active (not archived) item batches are requested.
const FILTERS = '&isArchived=false';

// Nabis's inventory address. If the first sync log says none of these worked,
// set a GitHub "variable" called NABIS_INVENTORY_PATH to the right one (e.g. /inventory).
const CANDIDATE_PATHS = process.env.NABIS_INVENTORY_PATH
  ? [process.env.NABIS_INVENTORY_PATH]
  : ['/inventory', '/inventories', '/inventory-items', '/skus', '/products'];

const PAGE_SIZE = 500;     // Nabis max
const SPACING_MS = 1100;   // Nabis v3 allows 60 requests/minute
const MAX_PAGES = 40;
const OUT = path.join(__dirname, 'data', 'inventory.json');
const INSPECT = process.argv.includes('--inspect') || process.env.INSPECT === '1';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastCall = 0;
let LAST_PATH = '';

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
    const first = await call(`${BASE}${p}?page=0&limit=${PAGE_SIZE}${FILTERS}`, key);
    if (first.status === 401 || first.status === 403) throw new Error(`Nabis rejected this API key (HTTP ${first.status})`);
    if (!first.ok) { lastErr = `${p} → HTTP ${first.status}`; continue; }
    let body = first.body;
    while (true) {
      const batch = rowsOf(body);
      rows.push(...batch);
      const more = body && typeof body === 'object' && 'nextPage' in body ? !!body.nextPage : batch.length >= PAGE_SIZE;
      page++;
      if (!more || page >= MAX_PAGES) break;
      const next = await call(`${BASE}${p}?page=${page}&limit=${PAGE_SIZE}${FILTERS}`, key);
      if (!next.ok) throw new Error(`${p} page ${page} → HTTP ${next.status}`);
      body = next.body;
    }
    console.log(`   Used Nabis address ${p} — ${rows.length} rows`);
    LAST_PATH = p;
    return rows;
  }
  throw new Error(`No inventory address worked (${lastErr}). Set NABIS_INVENTORY_PATH.`);
}

// ---- Helpers to read a field even if Nabis names it slightly differently.
function get(o, dotted) { return dotted.split('.').reduce((v, k) => (v == null ? v : v[k]), o); }
function pick(o, keys) { for (const k of keys) { const v = get(o, k); if (v !== undefined && v !== null && v !== '') return v; } return undefined; }
const str = (v) => (v == null ? '' : String(v)).trim();
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };

// Last "Indica" / "Sativa" / "Hybrid" word in a product name, if any
function typeFromName(name) {
  const m = String(name || '').match(/\b(indica|sativa|hybrid)\b(?!.*\b(indica|sativa|hybrid)\b)/i);
  return m ? m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase() : '';
}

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
// Nabis's /inventory sends ONE ROW PER SKU + BATCH, with stock split across
// warehouses in "warehouseCounts". In v3 the product details sit inside an
// "item" object and the batch details inside a "batch" object; the v2 names
// are kept as fallbacks.
const sumCounts = (list, field) => (Array.isArray(list) ? list.reduce((t, w) => t + (Number(w?.[field]) || 0), 0) : null);

function normalize(rows, brandName) {
  const map = new Map();
  for (const r of rows) {
    const rawCode = pick(r, ['item.code', 'skuCode', 'sku.code', 'sku.skuCode', 'code', 'skuId']);
    const code = typeof rawCode === 'object' ? '' : str(rawCode);
    if (!code) continue;
    let s = map.get(code);
    if (!s) {
      const name = str(pick(r, ['item.name', 'skuName', 'name', 'displayName', 'sku.name', 'productName'])) || code;
      s = {
        skuCode: code,
        name,
        category: str(pick(r, ['item.inventoryCategory', 'skuInventoryCategory', 'category', 'sku.category', 'inventoryCategory'])) || guessCategory(name),
        inventoryClass: str(pick(r, ['item.inventoryClass', 'skuInventoryClass', 'inventoryClass'])),
        unit: str(pick(r, ['item.unit', 'skuUnit', 'unit'])),
        productLine: str(pick(r, ['item.productLine', 'skuProductLine', 'productLine'])),
        // The type written in the product name (e.g. "... - Hybrid") wins: some Nabis
        // strain-type fields are set wrong, while the names match the printed menu.
        strainType: typeFromName(name) || strainLabel(pick(r, ['item.strainType', 'skuStrainType', 'strainType', 'strainEffect', 'sku.strainType'])),
        strainName: str(pick(r, ['strainName', 'strain.name'])),
        casePackSize: num(pick(r, ['item.quantityPerUnitOfMeasure', 'skuCasePackSize', 'casePackSize', 'caseSize', 'unitsPerCase'])),
        listPrice: num(pick(r, ['item.pricePerUnit', 'skuPricePerUnit', 'listPrice', 'pricePerUnit', 'wholesalePrice', 'price'])),
        // Hidden on the menu if the item batch or the item itself is archived
        active: !(r.isArchived === true || get(r, 'item.isArchived') === true),
        isSample: pick(r, ['item.isSample', 'skuIsSample', 'isSample']) === true || /\bSAMPLE\b/i.test(code + ' ' + name),
        availableUnits: 0,
        incomingUnits: 0,
        batches: [],
      };
      map.set(code, s);
    }
    // Stock for this batch = total across all warehouses
    const wc = pick(r, ['warehouseCounts']);
    const avail = Array.isArray(wc) ? sumCounts(wc, 'available') : (num(pick(r, ['availableUnits', 'available', 'quantityAvailable', 'availableQuantity'])) || 0);
    const inc   = Array.isArray(wc) ? sumCounts(wc, 'incoming')  : (num(pick(r, ['incomingUnits', 'incoming', 'quantityIncoming', 'incomingQuantity'])) || 0);
    // AVAILABLE ONLY: skip batches with nothing available right now (incoming stock is ignored)
    if (!(avail > 0)) continue;
    // Total THC % for the batch (NOT the separate THCa field)
    let thc = num(pick(r, ['batch.thcPercentage', 'batch.calculatedThcPercentage', 'batchThcPercentage', 'thcPercentage', 'totalThcPercentage', 'skuThcPotencyPercentage']));
    if (!(thc > 0)) thc = null;
    // v3 sends NO-BATCH when no batch was recorded - show that as blank
    let batchCode = str(pick(r, ['batch.code', 'batchCode', 'batchNumber']));
    if (batchCode === 'NO-BATCH') batchCode = '';
    const existing = s.batches.find((x) => x.batchCode === batchCode);
    if (existing) { existing.availableUnits += avail; if (existing.thc == null) existing.thc = thc; }
    else s.batches.push({ batchCode, thc, availableUnits: avail, incomingUnits: 0 });
    s.availableUnits += avail;
  }
  return [...map.values()];
}

function guessCategory(name) {
  const n = name.toLowerCase();
  if (/\baio\b|all[- ]in[- ]one|disposable/.test(n)) return 'ALL-IN-ONE';
  if (/\bcart|cartridge|pod\b/.test(n)) return 'VAPE';
  if (/pre[- ]?roll|joint|infused roll/.test(n)) return 'PRE-ROLL';
  if (/flower|smalls|minis|\b(3\.5|7|14|28)\s?g\b/.test(n)) return 'FLOWER';
  if (/gumm|chocolate|edible|chew|mint|bar\b/.test(n)) return 'EDIBLES';
  if (/badder|rosin|resin|wax|shatter|diamond|sauce|concentrate/.test(n)) return 'CONCENTRATE';
  return 'Other';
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
  const report = { generatedAt: out.generatedAt, note: 'Field names Nabis sent, for troubleshooting. Safe to ignore.', brands: {} };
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
      const skus = normalize(rows, brand.name);
      report.brands[brand.id] = { path: LAST_PATH, rows: rows.length, fields: rows[0] ? describeKeys(rows[0]) : [], sample: rows[0] || null,
        found: { withPrice: skus.filter(x => x.listPrice != null).length, withStock: skus.filter(x => x.availableUnits > 0).length, withIncoming: skus.filter(x => x.incomingUnits > 0).length } };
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
  fs.writeFileSync(path.join(path.dirname(OUT), 'nabis-fields.json'), JSON.stringify(report, null, 1));
  console.log(`\nSaved ${OUT}`);
  if (failures === BRANDS.length) { console.log('Every brand failed — marking this run as failed.'); process.exit(1); }
})();
