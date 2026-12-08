// Beleefd ophalen: respecteert robots.txt, eigen User-Agent, pauze tussen verzoeken per host.
export const UA = "Mozilla/5.0 (compatible; DiscountFreddyBot/1.0)";
const robotsCache = new Map();
const lastHit = new Map();
const DELAY_MS = 1500;

async function robotsRules(origin) {
  if (robotsCache.has(origin)) return robotsCache.get(origin);
  let rules = [];
  try {
    const res = await fetch(origin + "/robots.txt", { headers: { "User-Agent": UA } });
    if (res.ok) rules = parseRobots(await res.text());
  } catch { /* geen robots.txt bereikbaar: niets verboden */ }
  robotsCache.set(origin, rules);
  return rules;
}

// Geeft de regels voor onze bot terug (specifieke groep, anders "*"). Langste match wint.
export function parseRobots(txt) {
  const groups = []; let cur = null, lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim(); if (!line) continue;
    const i = line.indexOf(":"); if (i < 0) continue;
    const k = line.slice(0, i).trim().toLowerCase(), v = line.slice(i + 1).trim();
    if (k === "user-agent") {
      if (!lastWasAgent) groups.push((cur = { agents: [], rules: [] }));
      cur.agents.push(v.toLowerCase()); lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (cur && (k === "allow" || k === "disallow")) cur.rules.push({ allow: k === "allow", path: v });
    }
  }
  // Alle groepen voor onze bot samenvoegen; zijn er geen, dan alle "*"-groepen (sommige sites hebben er meerdere)
  const mine = groups.filter((g) => g.agents.some((a) => a !== "*" && "discountfreddybot".includes(a)));
  return (mine.length ? mine : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
}

function toRegex(p) {
  return new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
}

export function allowed(rules, pathAndQuery) {
  let best = null;
  for (const r of rules) {
    if (!r.path) continue; // lege Disallow = alles mag
    if (toRegex(r.path).test(pathAndQuery) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
  }
  return !best || best.allow;
}

export async function politeFetch(url, init = {}) {
  const u = new URL(url);
  const rules = await robotsRules(u.origin);
  if (!allowed(rules, u.pathname + u.search)) throw new Error(`robots.txt verbiedt ${u.pathname}`);
  const wait = (lastHit.get(u.host) || 0) + DELAY_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastHit.set(u.host, Date.now());
  let res;
  try {
    res = await fetch(url, { ...init, headers: { "User-Agent": UA, "Accept-Language": "nl-BE,nl;q=0.9", ...init.headers } });
  } catch (e) {
    const c = e.cause; // "fetch failed" zegt niets: toon de echte reden (bv. ECONNRESET, timeout, te grote headers)
    throw new Error(`${u.host}: ${e.message}${c ? ` (${[c.code, c.message].filter(Boolean).join(": ")})` : ""}`);
  }
  if (!res.ok) throw new Error(`${u.host} gaf ${res.status}`);
  return res;
}

// Haalt alle schema.org Product-objecten met een Offer uit JSON-LD in een HTML-pagina.
export function jsonLdProducts(html) {
  const out = [];
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data; try { data = JSON.parse(m[1].trim()); } catch { continue; }
    const walk = (n) => {
      if (Array.isArray(n)) return n.forEach(walk);
      if (!n || typeof n !== "object") return;
      if (n["@type"] === "Product" || (Array.isArray(n["@type"]) && n["@type"].includes("Product"))) out.push(n);
      if (n["@graph"]) walk(n["@graph"]);
      if (n.itemListElement) walk(n.itemListElement.map((e) => e.item || e));
    };
    walk(data);
  }
  return out;
}

export const num = (v) => (v === null || v === undefined || v === "" ? NaN : +String(v).replace(",", ".").replace(/[^\d.]/g, ""));
export const isoDay = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
export const addDays = (n) => isoDay(new Date(Date.now() + n * 864e5));

// "ma. 08.12 - za. 13.12" of "08/12 - 13/12" -> {from, until} (jaar wordt aangevuld)
export function parseRange(text) {
  const m = String(text || "").match(/(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\D+(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?/);
  if (!m) return null;
  const y = new Date().getFullYear();
  const mk = (d, mo, yr) => {
    let year = yr ? (+yr < 100 ? 2000 + +yr : +yr) : y;
    if (!yr && +mo < new Date().getMonth() - 5) year = y + 1; // jaarwissel
    return `${year}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  };
  return { from: mk(m[1], m[2], m[3]), until: mk(m[4], m[5], m[6]) };
}
