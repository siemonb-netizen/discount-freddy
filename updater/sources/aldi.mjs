// Aldi België: promopagina's, gelezen via de schema.org-gegevens (JSON-LD) in de HTML.
// ONGETEST vanuit de bouwomgeving (aldi.be was daar niet bereikbaar); eerste GitHub Actions-run bevestigt het.
import { politeFetch, jsonLdProducts, num, addDays } from "../lib/polite.mjs";

export const name = "aldi";
const PAGES = [
  "https://www.aldi.be/nl/onze-aanbiedingen.html",
];

export async function fetchPromos() {
  const out = [];
  for (const page of PAGES) {
    const html = await (await politeFetch(page)).text();
    for (const p of jsonLdProducts(html)) {
      const offers = [].concat(p.offers || []).flatMap((o) => o.offers || o);
      const o = offers[0]; if (!o) continue;
      const now = num(o.price ?? o.lowPrice);
      const old = num(o.priceSpecification?.find?.((s) => /strike|list/i.test(s.priceType || ""))?.price ?? o.highPrice);
      if (!(now > 0) || !(old > now)) continue;
      out.push({
        supermarket: "Aldi",
        external_id: p.sku || p.productID || p.url || p.name,
        product: p.name, category: p.category || null, promo_type: null,
        regular_price: old, promo_price: now, unit: null,
        valid_from: o.validFrom?.slice(0, 10), valid_until: o.priceValidUntil?.slice(0, 10) || addDays(6),
        url: p.url || page,
      });
    }
  }
  if (!out.length) throw new Error("geen promo's met oude prijs gevonden in de JSON-LD van aldi.be");
  return out;
}
