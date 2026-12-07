# Discount Freddy

Website die supermarktpromoties per dag rangschikt op korting. Statische site (HTML/CSS/JS) op GitHub Pages, data in Supabase.

## Onderdelen
- `index.html`, `style.css`, `app.js`: de site. Bovenaan een datumkiezer (pijltjes of kalender, standaard vandaag), onderaan 4 knoppen: Winkel radar, Boodschappenlijst, Favoriete producten, Mijn profiel. Lijst, favorieten en profiel worden op het toestel bewaard (localStorage).
- `config.js`: Supabase Project URL en `anon public` key.
- `supabase/schema.sql`: tabellen, ranking-view en leesrechten. `supabase/seed.sql`: testdata.
- `updater/`: dagelijkse update. `run.mjs` draait elke bron in `updater/sources/` apart en zet de promo's in Supabase (upsert). Een kapotte bron stopt de rest niet.
- `data/promoties.csv`: promo's die je zelf invoert (bron `manual`).
- `.github/workflows/daily-update.yml`: draait elke ochtend om 05:00 UTC (06:00/07:00 in Brussel) en is ook handmatig te starten.

## Opzetten
1. Supabase: SQL Editor, voer `supabase/schema.sql` uit en daarna (optioneel) `supabase/seed.sql`.
2. Vul in `config.js` de Project URL en de `anon public` key in.
3. GitHub: Settings > Secrets and variables > Actions: `SUPABASE_URL` en `SUPABASE_SERVICE_ROLE_KEY`.
4. GitHub Pages: Settings > Pages > Deploy from branch `main`, map `/ (root)`.

Lokaal testen zonder te schrijven: `node updater/run.mjs --dry`.

## Als app installeren
De site is een PWA (`manifest.webmanifest`, `sw.js`, iconen in `img/`).
- iPhone: open de site in Safari, deel-icoon, "Zet op beginscherm".
- Android: open de site in Chrome, "App installeren" (of ⋮ > "Toevoegen aan startscherm").
Verhoog bij elke update `?v=N` in `index.html` én in `sw.js` (CORE-lijst + CACHE "df-vN").
