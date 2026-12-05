// Lidl België: de pagina "Acties van de week". Elke product-tegel bevat zijn gegevens als JSON
// in het attribuut data-grid-data (server-side meegestuurd). Geen zoek-API: robots.txt verbiedt ?offset= en sort=.
import { politeFetch, addDays, isoDay } from "../lib/polite.mjs";

export const name = "lidl";
const PAGES = ["https://www.lidl.be/c/nl-BE/store/acties-deze-week/a10082242"];

const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const fromUnix = (t) => (t ? isoDay(new Date(t * 1000)) : null);

export function parseLidl(html, pageUrl = PAGES[0]) {
  const out = [];
  for (const m of html.matchAll(/data-grid-data="([^"]*)"/g)) {
    let d; try { d = JSON.parse(decode(m[1])); } catch { continue; }
    const price = d.price || {};
    const now = +price.price, old = +(price.oldPrice ?? price.discount?.deletedPrice);
    if (!(now > 0) || !(old > now)) continue; // enkel echte kortingen
    const v2 = d.stockAvailability?.badgeInfoV2?.[0];
    out.push({
      supermarket: "Lidl",
      external_id: String(d.productId || d.erpNumber || d.itemId || d.canonicalUrl),
      product: String(d.fullTitle || d.title || "").trim(),
      category: d.category || d.keyfacts?.analyticsCategory || null,
      promo_type: price.discount?.discountText || (price.discount?.percentageDiscount ? `-${price.discount.percentageDiscount}%` : null),
      regular_price: old, promo_price: now,
      unit: price.packaging?.text || price.basePrice?.text || null,
      valid_from: fromUnix(d.storeStartDate || v2?.validFrom),
      valid_until: fromUnix(d.storeEndDate || v2?.validUntil) || addDays(6),
      url: d.canonicalUrl ? new URL(d.canonicalUrl, pageUrl).href : pageUrl,
    });
  }
  return out;
}

export async function fetchPromos() {
  const out = [];
  for (const page of PAGES) out.push(...parseLidl(await (await politeFetch(page)).text(), page));
  if (!out.length) throw new Error("geen promo's gevonden: structuur van lidl.be veranderd?");
  return out;
}
