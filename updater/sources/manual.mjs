// Bron "manual": leest data/promoties.csv uit de repo. Je kan dit bestand rechtstreeks op GitHub aanpassen.
// Kolommen: supermarkt;product;categorie;promo;normale_prijs;promo_prijs;eenheid;van;tot;link
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const name = "manual";

export async function fetchPromos() {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../data/promoties.csv");
  const lines = (await readFile(file, "utf8")).split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
  const [, ...rows] = lines; // eerste regel = kolomnamen
  const num = (s) => +String(s).replace(",", ".").replace(/[€\s]/g, "");
  return rows.map((l) => {
    const [supermarket, product, category, promo_type, regular, promo, unit, from, until, url] = l.split(";").map((s) => s?.trim());
    return {
      supermarket, product, category, promo_type, unit, url,
      regular_price: num(regular), promo_price: num(promo),
      valid_from: from || undefined, valid_until: until,
      external_id: `${product}|${from || ""}`.toLowerCase(),
    };
  });
}
