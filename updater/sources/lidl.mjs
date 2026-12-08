// Lidl België: de pagina's "Acties van de week" en "Weekenddeals". Elke product-tegel bevat zijn gegevens als JSON
// in het attribuut data-grid-data (server-side meegestuurd). Geen zoek-API: robots.txt verbiedt ?offset= en sort=.
// Ook Lidl Plus-prijzen (enkel met de app) worden meegenomen, met "Lidl Plus" in het promotype.
import { politeFetch, addDays, isoDay } from "../lib/polite.mjs";

export const name = "lidl";
const PAGES = [
  "https://www.lidl.be/c/nl-BE/store/acties-deze-week/a10082242",
  "https://www.lidl.be/c/nl-BE/store/weekenddeals/a10077355",
];

const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const fromUnix = (t) => (t ? isoDay(new Date(t * 1000)) : null);

// Kies de prijs met echte korting: eerst de gewone actieprijs, anders de Lidl Plus-prijs.
function pickPrice(d) {
  const p = d.price || {};
  const old = +(p.oldPrice || p.discount?.deletedPrice || 0);
  if (+p.price > 0 && old > +p.price) return { price: p, now: +p.price, old, plus: false };
  for (const lp of d.lidlPlus || []) {
    const q = lp.price || {};
    const o = +(q.oldPrice || q.discount?.deletedPrice || 0);
    if (+q.price > 0 && o > +q.price) return { price: q, now: +q.price, old: o, plus: true, highlight: lp.highlightText };
  }
  return null;
}

export function parseLidl(html, pageUrl = PAGES[0]) {
  const out = [];
  for (const m of html.matchAll(/data-grid-data="([^"]*)"/g)) {
    let d; try { d = JSON.parse(decode(m[1])); } catch { continue; }
    const pp = pickPrice(d);
    if (!pp) continue; // enkel echte kortingen (met doorstreepte prijs)
    const disc = pp.price.discount || {};
    const label = disc.discountText || pp.highlight || (disc.percentageDiscount ? `-${disc.percentageDiscount}%` : null);
    const v2 = d.stockAvailability?.badgeInfoV2?.[0];
    out.push({
      supermarket: "Lidl",
      external_id: String(d.productId || d.erpNumber || d.itemId || d.canonicalUrl),
      product: String(d.fullTitle || d.title || "").trim(),
      category: d.category?.trim() || d.keyfacts?.analyticsCategory || null,
      promo_type: pp.plus ? ["Lidl Plus", label].filter(Boolean).join(" ") : label,
      regular_price: pp.old, promo_price: pp.now,
      unit: pp.price.packaging?.text || pp.price.basePrice?.text || null,
      valid_from: fromUnix(d.storeStartDate || v2?.validFrom),
      valid_until: fromUnix(d.storeEndDate || v2?.validUntil) || addDays(6),
      url: d.canonicalUrl ? new URL(d.canonicalUrl, pageUrl).href : pageUrl,
    });
  }
  return out;
}

export async function fetchPromos() {
  const out = [], errors = [];
  for (const page of PAGES) {
    try { out.push(...parseLidl(await (await politeFetch(page)).text(), page)); }
    catch (e) { errors.push(`${new URL(page).pathname}: ${e.message}`); }
  }
  if (!out.length) throw new Error(errors.length ? errors.join(" | ") : "geen promo's gevonden: structuur van lidl.be veranderd?");
  for (const e of errors) console.warn(`  ! lidl: ${e}`);
  return out;
}
