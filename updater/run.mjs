// Dagelijkse promo-update: draait elke bron apart, zodat één kapotte bron de rest niet stopt.
// Nodig (GitHub Secrets): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
import { readdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const URL_ = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const DRY = !URL_ || !KEY || process.argv.includes("--dry");
const ONLY = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
const TIMEOUT_MS = 120_000;

async function sb(pathAndQuery, init = {}) {
  const res = await fetch(`${URL_}/rest/v1/${pathAndQuery}`, {
    ...init,
    headers: { apikey: KEY, ...(KEY.startsWith("eyJ") ? { Authorization: `Bearer ${KEY}` } : {}), "Content-Type": "application/json", ...init.headers },
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  return res.status === 204 ? null : res.json().catch(() => null);
}

async function supermarketIds() {
  const rows = await sb("supermarkets?select=id,name");
  return Object.fromEntries(rows.map((r) => [r.name.toLowerCase(), r.id]));
}

function validate(p) {
  const need = ["supermarket", "external_id", "product", "regular_price", "promo_price", "valid_until"];
  for (const k of need) if (p[k] === undefined || p[k] === null || p[k] === "") throw new Error(`veld ${k} ontbreekt`);
  if (!(+p.regular_price > 0) || !(+p.promo_price >= 0) || +p.promo_price > +p.regular_price)
    throw new Error(`ongeldige prijzen voor ${p.product}`);
}

function withTimeout(promise, ms) {
  let t;
  const timer = new Promise((_, rej) => { t = setTimeout(() => rej(new Error(`timeout na ${ms / 1000}s`)), ms); });
  return Promise.race([promise, timer]).finally(() => clearTimeout(t));
}

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "sources");
const files = (await readdir(dir)).filter((f) => f.endsWith(".mjs") && !f.startsWith("_"));
const ids = DRY ? {} : await supermarketIds();
let failures = 0, attempted = 0;

for (const file of files) {
  const mod = await import(pathToFileURL(path.join(dir, file)));
  const name = mod.name || file;
  if (ONLY && ONLY !== name) continue;
  if (mod.enabled === false) { console.log(`- ${name}: uitgeschakeld (${mod.disabledReason || ""})`); continue; }
  const started = new Date().toISOString();
  attempted++;
  try {
    const promos = await withTimeout(mod.fetchPromos(), TIMEOUT_MS);
    const rows = [], seen = new Set();
    for (const p of promos) {
      try { validate(p); } catch (e) { console.warn(`  ! ${name}: ${e.message}`); continue; }
      const sid = ids[p.supermarket.toLowerCase()];
      if (!DRY && !sid) { console.warn(`  ! onbekende supermarkt "${p.supermarket}"`); continue; }
      const key = `${p.supermarket}|${p.external_id}`;
      if (seen.has(key)) continue; seen.add(key);
      rows.push({
        supermarket_id: sid, external_id: String(p.external_id), source: name,
        product: p.product, category: p.category || null, promo_type: p.promo_type || null,
        regular_price: +p.regular_price, promo_price: +p.promo_price, unit: p.unit || null,
        valid_from: p.valid_from || started.slice(0, 10), valid_until: p.valid_until,
        url: p.url || null, updated_at: started,
      });
    }
    if (DRY) console.log(JSON.stringify(rows.slice(0, 3), null, 2));
    else if (rows.length)
      await sb("promotions?on_conflict=supermarket_id,external_id", {
        method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows),
      });
    if (!DRY) await sb("scrape_runs", { method: "POST", body: JSON.stringify({ source: name, started_at: started, ok: true, found: rows.length }) });
    console.log(`✓ ${name}: ${rows.length} promo's`);
  } catch (e) {
    failures++;
    console.error(`✗ ${name}: ${e.message}`);
    if (!DRY) await sb("scrape_runs", { method: "POST", body: JSON.stringify({ source: name, started_at: started, ok: false, error: String(e.message).slice(0, 2000) }) }).catch(() => {});
  }
}

// Verlopen promoties ouder dan 30 dagen opruimen
if (!DRY) {
  const cutoff = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  await sb(`promotions?valid_until=lt.${cutoff}`, { method: "DELETE" }).catch((e) => console.warn("opruimen mislukt:", e.message));
}
if (attempted && failures === attempted) process.exit(1); // alleen rood als álles faalt
