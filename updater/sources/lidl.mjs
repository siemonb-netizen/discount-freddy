// Lidl België: weekpromo's via de zoek-API die de website zelf gebruikt.
// ONGETEST vanuit de bouwomgeving (lidl.be was daar niet bereikbaar); eerste GitHub Actions-run bevestigt het.
import { politeFetch, num, parseRange, addDays } from "../lib/polite.mjs";

export const name = "lidl";
const BASE = "https://www.lidl.be/q/api/search?assortment=BE&locale=nl_BE&version=v2.0.0";
const PAGE = 48, MAX = 600;

export async function fetchPromos() {
  const out = [];
  for (let offset = 0; offset < MAX; offset += PAGE) {
    const res = await politeFetch(`${BASE}&offset=${offset}&fetchsize=${PAGE}&sort=relevancy&discountFilter=true`, { headers: { Accept: "application/json" } });
    const json = await res.json();
    const items = json.items || [];
    for (const it of items) {
      const d = it.gridbox?.data || it.data || it;
      const price = d.price || {};
      const now = num(price.price), old = num(price.oldPrice ?? price.discount?.deletedPrice);
      if (!(now > 0) || !(old > now)) continue; // enkel echte kortingen
      const badge = [...(d.stockAvailability?.badgeInfo?.badges || []), ...(d.ribbons || [])].map((b) => b.text).join(" ");
      const range = parseRange(badge);
      out.push({
        supermarket: "Lidl",
        external_id: d.productId || d.erpNumber || d.itemId || d.canonicalUrl,
        product: (d.fullTitle || d.title || d.keyfacts?.title || "").trim(),
        category: d.category || d.keyfacts?.supplementalDescription || null,
        promo_type: price.discount?.discountText || (price.discount?.percentageDiscount ? `-${price.discount.percentageDiscount}%` : null),
        regular_price: old, promo_price: now,
        unit: price.packaging?.text || price.basePrice?.text || null,
        valid_from: range?.from, valid_until: range?.until || addDays(6),
        url: d.canonicalUrl ? new URL(d.canonicalUrl, "https://www.lidl.be").href : null,
      });
    }
    if (items.length < PAGE) break;
  }
  if (!out.length) throw new Error("geen promo's gevonden: structuur van de Lidl-API veranderd?");
  return out;
}
