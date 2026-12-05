// Sjabloon voor een winkel-scraper. Kopieer naar bv. lidl.mjs (bestanden met _ worden overgeslagen).
// Elke bron draait apart: een fout hier stopt de andere winkels niet.
export const name = "voorbeeld";
export const enabled = false;
export const disabledReason = "sjabloon";

export async function fetchPromos() {
  // const res = await fetch("https://…", { headers: { "User-Agent": "DiscountFreddyBot/1.0" } });
  // return (await res.json()).items.map((it) => ({
  //   supermarket: "Lidl", external_id: it.id, product: it.title, category: it.category,
  //   promo_type: it.label, regular_price: it.oldPrice, promo_price: it.price, unit: it.unit,
  //   valid_from: "2026-12-07", valid_until: "2026-12-13", url: it.url,
  // }));
  return [];
}
