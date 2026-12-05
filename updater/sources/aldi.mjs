// Aldi België: de pagina's "aanbiedingen" (deze week) en "aanbiedingen-volgende-week".
// De HTML bevat per blok een kop zoals "Vanaf-ma-30-11-Verspromo-s" en per product data-testid-velden.
import { parse } from "node-html-parser";
import { politeFetch, isoDay } from "../lib/polite.mjs";

export const name = "aldi";
const PAGES = ["https://www.aldi.be/aanbiedingen.html", "https://www.aldi.be/aanbiedingen-volgende-week.html"];

const num = (s) => { const v = parseFloat(String(s || "").replace(",", ".").replace(/[^\d.]/g, "")); return isFinite(v) ? v : NaN; };

// dd, mm -> ISO-datum in het jaar dat het dichtst bij vandaag ligt
export function nearDate(d, m, today = new Date()) {
  let best = null;
  for (const y of [today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1]) {
    const dt = new Date(Date.UTC(y, m - 1, d, 12));
    if (!best || Math.abs(dt - today) < Math.abs(best - today)) best = dt;
  }
  return best.toISOString().slice(0, 10);
}
const plus = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Geldigheid afleiden uit de bloknaam (data-hash)
export function validity(hash, today = new Date()) {
  const h = hash || "";
  if (/^App-promo/i.test(h)) return null; // enkel met de ALDI-app: overslaan
  let m = h.match(/Geldig-van-[a-z]+-(\d{1,2})-(\d{1,2})-t-e-m-+[a-z]+-(\d{1,2})-(\d{1,2})/i);
  if (m) return { from: nearDate(+m[1], +m[2], today), until: nearDate(+m[3], +m[4], today) };
  m = h.match(/Vanaf-[a-z]+-(\d{1,2})-(\d{1,2})/i);
  if (m) {
    const from = nearDate(+m[1], +m[2], today);
    if (/Weekend/i.test(h)) return { from, until: plus(from, 2) };
    if (/Verspromo/i.test(h)) { const wd = (new Date(from + "T12:00:00Z").getUTCDay() + 6) % 7; return { from, until: plus(from, wd <= 5 ? 5 - wd : 6) }; } // t/m zaterdag
    return { from, until: plus(from, 6) };
  }
  if (/Laatste-kans/i.test(h)) { const t = isoDay(today); return { from: t, until: plus(t, 2) }; }
  return null;
}

const tid = (el, suffix) => el.querySelector(`[data-testid$="${suffix}"]`);
const txt = (el) => (el ? el.text.replace(/\s+/g, " ").trim() : "");

export function parseAldi(html, today = new Date(), pageUrl = PAGES[0]) {
  const root = parse(html);
  const out = [];
  for (const grid of root.querySelectorAll('[data-testid="product-tile-grid"]')) {
    const v = validity(grid.getAttribute("data-hash"), today);
    if (!v) continue;
    const category = txt(tid(grid, "product-tile-grid-headline")) || null;
    for (const tile of grid.querySelectorAll('[role="link"]')) {
      const product = [txt(tid(tile, "brand-name")), txt(tid(tile, "product-name"))].filter(Boolean).join(" ");
      const now = num(txt(tid(tile, "tag-current-price-amount")));
      const old = num(txt(tid(tile, "tag-cross-price-label")));
      if (!product || !(now > 0) || !(old > now)) continue;
      const rel = tile.querySelector("a[href]")?.getAttribute("href");
      const href = rel ? new URL(rel, pageUrl).href : null;
      out.push({
        supermarket: "Aldi",
        external_id: `${(href || product).replace(/^https?:\/\/[^/]+/, "")}|${v.from}`,
        product, category,
        promo_type: txt(tid(tile, "tag-promo-label")) || null,
        regular_price: old, promo_price: now,
        unit: txt(tid(tile, "tag-sales-unit")) || null,
        valid_from: v.from, valid_until: v.until, url: href,
      });
    }
  }
  return out;
}

export async function fetchPromos() {
  const out = [];
  for (const page of PAGES) out.push(...parseAldi(await (await politeFetch(page)).text(), new Date(), page));
  if (!out.length) throw new Error("geen promo's gevonden: structuur van aldi.be veranderd?");
  return out;
}
