(function () {
  "use strict";
  const cfg = window.DF_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const eur = new Intl.NumberFormat("nl-BE", { style: "currency", currency: "EUR" });
  const dayShort = new Intl.DateTimeFormat("nl-BE", { day: "numeric", month: "short" });
  const dayLong = new Intl.DateTimeFormat("nl-BE", { weekday: "short", day: "numeric", month: "short" });
  const live = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);

  // ---------- opslag op dit toestel ----------
  const store = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem("df_" + k)) ?? d; } catch { return d; } },
    set: (k, v) => localStorage.setItem("df_" + k, JSON.stringify(v)),
  };
  let shopList = store.get("list", []);      // [{id, text, done, promo?}]
  let favs = store.get("favs", []);          // [productnaam]
  let profile = store.get("profile", { name: "", stores: [], onlyMine: false });

  // ---------- datum ----------
  const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const today = () => iso(new Date());
  let day = today();
  const shift = (isoDay, n) => { const d = new Date(isoDay + "T12:00:00"); d.setDate(d.getDate() + n); return iso(d); };

  function renderDate() {
    const diff = Math.round((new Date(day + "T12:00:00") - new Date(today() + "T12:00:00")) / 864e5);
    const names = { "-1": "Gisteren", 0: "Vandaag", 1: "Morgen" };
    const label = dayLong.format(new Date(day + "T12:00:00"));
    $("dateLabel").textContent = names[diff] !== undefined ? `${names[diff]} · ${label}` : label;
    $("dateInput").value = day;
  }
  function setDay(d) { if (!d) return; day = d; renderDate(); load(); }
  $("prevDay").onclick = () => setDay(shift(day, -1));
  $("nextDay").onclick = () => setDay(shift(day, 1));
  $("dateInput").addEventListener("change", (e) => setDay(e.target.value));
  $("dateInput").addEventListener("click", (e) => { try { e.target.showPicker(); } catch {} });

  // ---------- data ----------
  let rows = [];
  let activeStore = "";

  function demo() {
    // Fictieve voorbeelddata, zolang Supabase niet gekoppeld is. Wisselt per week zodat de datumkiezer iets doet.
    const t = new Date(today() + "T12:00:00");
    const monday = shift(today(), -((t.getDay() + 6) % 7));
    const wk = (n) => ({ valid_from: shift(monday, 7 * n), valid_until: shift(monday, 7 * n + 6) });
    const d = [
      ["Lidl", "#0050aa", "Aardbeien 500 g", "Fruit", "-50%", 3.99, 1.99, "per doos", 0],
      ["Carrefour", "#004e9f", "Waspoeder 40 wasbeurten", "Huishouden", "1+1 gratis", 25.98, 12.99, "per 2 stuks", 0],
      ["Colruyt", "#e2001a", "Frisdrank cola 6 x 1,5 L", "Dranken", "3+3 gratis", 11.94, 5.97, "per pak", 0],
      ["Colruyt", "#e2001a", "Koffiebonen 1 kg", "Ontbijt", "-40%", 14.99, 8.99, "per kg", 0],
      ["Lidl", "#0050aa", "Gemalen rundsvlees 1 kg", "Vlees", "-30%", 9.99, 6.99, "per kg", 0],
      ["Delhaize", "#d2232a", "Kipfilet", "Vlees", "2de aan halve prijs", 11.98, 8.99, "per 2 x 500 g", 0],
      ["Albert Heijn", "#00a0e2", "Pindakaas 600 g", "Ontbijt", "-25%", 3.79, 2.84, "per pot", 0],
      ["Aldi", "#00205b", "Bananen 1 kg", "Fruit", "Prijsdaler", 1.89, 1.49, "per kg", 0],
      ["Delhaize", "#d2232a", "Gouda jong belegen 500 g", "Zuivel", "-20%", 6.49, 5.19, "per stuk", 1],
      ["Aldi", "#00205b", "Halfvolle melk 6 x 1 L", "Zuivel", "Weekpromo", 6.54, 4.99, "per pak", 1],
      ["Carrefour", "#004e9f", "Koffiebonen 1 kg", "Ontbijt", "-35%", 13.99, 9.09, "per kg", 1],
      ["Lidl", "#0050aa", "Kipfilet 1 kg", "Vlees", "-30%", 10.99, 7.69, "per kg", -1],
    ];
    return d.map(([s, c, p, cat, t2, r, n, u, w], i) => ({
      id: i, supermarket: s, supermarket_color: c, product: p, category: cat, promo_type: t2,
      regular_price: r, promo_price: n, unit: u, ...wk(w),
      discount_pct: Math.round((1 - n / r) * 1000) / 10, savings: Math.round((r - n) * 100) / 100,
    })).filter((r) => r.valid_from <= day && day <= r.valid_until);
  }

  let loadSeq = 0;
  async function load() {
    const seq = ++loadSeq;
    $("status").textContent = live ? "Promo's laden…" : "";
    try {
      let data;
      if (!live) data = demo();
      else {
        const url = cfg.SUPABASE_URL.replace(/\/$/, "") +
          `/rest/v1/promotion_ranking?select=*&valid_from=lte.${day}&valid_until=gte.${day}`;
        const res = await fetch(url, { headers: { apikey: cfg.SUPABASE_ANON_KEY, Authorization: "Bearer " + cfg.SUPABASE_ANON_KEY } });
        if (!res.ok) throw new Error("Supabase gaf fout " + res.status);
        data = (await res.json()).map((r) => ({ ...r, regular_price: +r.regular_price, promo_price: +r.promo_price, discount_pct: +r.discount_pct, savings: +r.savings }));
      }
      if (seq !== loadSeq) return;
      rows = data;
      $("status").textContent = live ? "" : "Voorbeelddata: Supabase is nog niet gekoppeld.";
      fillCategories();
      renderAll();
    } catch (e) {
      if (seq === loadSeq) { rows = []; renderAll(); $("status").textContent = "Kon de promo's niet laden: " + e.message; }
    }
  }

  // ---------- helpers ----------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = (s) => String(s || "").toLowerCase().trim();
  const allStores = () => [...new Set(rows.map((r) => r.supermarket).concat(profile.stores))].sort();
  const colorOf = (name) => rows.find((r) => r.supermarket === name)?.supermarket_color || "#444";
  const isFav = (p) => favs.some((f) => norm(f) === norm(p));
  const inList = (r) => shopList.some((i) => i.promo && i.promo.id === r.id && i.promo.supermarket === r.supermarket);

  function fillCategories() {
    const sel = $("category"), cur = sel.value;
    sel.length = 1;
    [...new Set(rows.map((r) => r.category).filter(Boolean))].sort().forEach((c) => sel.add(new Option(c, c)));
    sel.value = [...sel.options].some((o) => o.value === cur) ? cur : "";
  }

  // ---------- Winkel radar ----------
  function visibleRows() {
    const mine = profile.onlyMine && profile.stores.length ? new Set(profile.stores) : null;
    return rows.filter((r) => !mine || mine.has(r.supermarket));
  }

  function renderChips() {
    const base = visibleRows();
    const counts = base.reduce((m, r) => ((m[r.supermarket] = (m[r.supermarket] || 0) + 1), m), {});
    const names = Object.keys(counts).sort();
    if (activeStore && !counts[activeStore]) activeStore = "";
    $("storeChips").innerHTML = [`<button class="chip ${activeStore ? "" : "on"}" data-store="" style="${activeStore ? "" : "background:var(--ink)"}">Alle<small>${base.length}</small></button>`]
      .concat(names.map((n) => `<button class="chip ${activeStore === n ? "on" : ""}" data-store="${esc(n)}" style="${activeStore === n ? `background:${esc(colorOf(n))}` : ""}">${esc(n)}<small>${counts[n]}</small></button>`))
      .join("");
  }
  $("storeChips").addEventListener("click", (e) => {
    const b = e.target.closest(".chip"); if (!b) return;
    activeStore = b.dataset.store; renderRadar();
  });

  function renderRadar() {
    renderChips();
    const q = norm($("search").value), cat = $("category").value, sort = $("sort").value;
    const asc = sort === "promo_price" || sort === "valid_until";
    const list = visibleRows()
      .filter((r) => (!q || norm(r.product).includes(q)) && (!activeStore || r.supermarket === activeStore) && (!cat || r.category === cat))
      .sort((a, b) => (a[sort] < b[sort] ? -1 : a[sort] > b[sort] ? 1 : 0) * (asc ? 1 : -1));
    $("list").innerHTML = list.map((r, i) => `
      <li class="item" data-key="${esc(r.supermarket)}|${esc(r.id)}">
        <div class="rank">${i + 1}</div>
        <div>
          <div class="product">${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.product)}</a>` : esc(r.product)}</div>
          <div class="meta">
            <span class="store" style="background:${esc(r.supermarket_color || "#444")}">${esc(r.supermarket)}</span>
            ${r.promo_type ? `<span class="tag">${esc(r.promo_type)}</span>` : ""}
            ${r.category ? `<span>${esc(r.category)}</span>` : ""}
            <span>t/m ${dayShort.format(new Date(r.valid_until + "T12:00:00"))}</span>
          </div>
        </div>
        <div class="price">
          <span class="pct">-${Math.round(r.discount_pct)}%</span>
          <div class="now">${eur.format(r.promo_price)}<span class="was">${eur.format(r.regular_price)}</span></div>
          <div class="acts">
            <button class="ibtn ${isFav(r.product) ? "on" : ""}" data-act="fav" aria-label="Favoriet">${isFav(r.product) ? "★" : "☆"}</button>
            <button class="ibtn ${inList(r) ? "on" : ""}" data-act="list" aria-label="Op boodschappenlijst">${inList(r) ? "✓" : "+"}</button>
          </div>
        </div>
      </li>`).join("");
    const st = $("status");
    if (rows.length && !list.length) st.textContent = "Geen promo's gevonden met deze filters.";
    else if (!rows.length && !st.textContent.startsWith("Kon")) st.textContent = "Geen promo's gevonden voor deze dag.";
    else if (st.textContent.startsWith("Geen")) st.textContent = live ? "" : "Voorbeelddata: Supabase is nog niet gekoppeld.";
  }
  ["search", "category", "sort"].forEach((id) => $(id).addEventListener("input", renderRadar));

  $("list").addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const [s, id] = b.closest(".item").dataset.key.split("|");
    const r = rows.find((x) => x.supermarket === s && String(x.id) === id); if (!r) return;
    if (b.dataset.act === "fav") toggleFav(r.product);
    else if (inList(r)) { shopList = shopList.filter((i) => !(i.promo && i.promo.id === r.id && i.promo.supermarket === r.supermarket)); saveList(); }
    else {
      shopList.push({ id: Date.now(), text: r.product, done: false,
        promo: { id: r.id, supermarket: r.supermarket, promo_price: r.promo_price, savings: r.savings, valid_until: r.valid_until } });
      saveList();
    }
  });

  // ---------- Boodschappenlijst ----------
  function saveList() { store.set("list", shopList); renderAll(); }
  $("listForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const t = $("listInput").value.trim(); if (!t) return;
    shopList.push({ id: Date.now(), text: t, done: false }); $("listInput").value = ""; saveList();
  });
  function renderList() {
    $("shopList").innerHTML = shopList.length ? shopList.map((i) => {
      const p = i.promo;
      const expired = p && p.valid_until < today();
      const hint = p ? `${esc(p.supermarket)} · ${eur.format(p.promo_price)}${expired ? " · promo verlopen" : ` · t/m ${dayShort.format(new Date(p.valid_until + "T12:00:00"))}`}`
                     : promoHint(i.text);
      return `<li class="row ${i.done ? "done" : ""}" data-id="${i.id}">
        <input type="checkbox" ${i.done ? "checked" : ""} aria-label="Afvinken">
        <div class="grow"><div>${esc(i.text)}</div>${hint ? `<div class="small">${hint}</div>` : ""}</div>
        <button class="ibtn" data-del aria-label="Verwijderen">✕</button></li>`;
    }).join("") : `<li class="status">Je lijst is leeg. Voeg iets toe of tik op + bij een promo.</li>`;
    const open = shopList.filter((i) => !i.done);
    const save = open.reduce((s, i) => s + (i.promo && i.promo.valid_until >= today() ? +i.promo.savings || 0 : 0), 0);
    $("listSummary").textContent = shopList.length ? `${open.length} te kopen${save ? ` · je bespaart ${eur.format(save)} met promo's` : ""}` : "";
    $("clearDone").hidden = !shopList.some((i) => i.done);
    $("listBadge").hidden = !open.length; $("listBadge").textContent = open.length;
  }
  function promoHint(text) {
    const q = norm(text); if (q.length < 3) return "";
    const best = rows.filter((r) => norm(r.product).includes(q)).sort((a, b) => b.discount_pct - a.discount_pct)[0];
    return best ? `<span class="hit">In promo: ${esc(best.supermarket)} ${eur.format(best.promo_price)} (-${Math.round(best.discount_pct)}%)</span>` : "";
  }
  $("shopList").addEventListener("click", (e) => {
    const li = e.target.closest(".row"); if (!li) return;
    const id = +li.dataset.id;
    if (e.target.matches("[data-del]")) shopList = shopList.filter((i) => i.id !== id);
    else if (e.target.matches("input[type=checkbox]")) shopList = shopList.map((i) => (i.id === id ? { ...i, done: e.target.checked } : i));
    else return;
    saveList();
  });
  $("clearDone").onclick = () => { shopList = shopList.filter((i) => !i.done); saveList(); };

  // ---------- Favoriete producten ----------
  function toggleFav(p) {
    favs = isFav(p) ? favs.filter((f) => norm(f) !== norm(p)) : favs.concat(p);
    store.set("favs", favs); renderAll();
  }
  function renderFavs() {
    $("favList").innerHTML = favs.length ? favs.map((f) => {
      const hits = rows.filter((r) => norm(r.product) === norm(f)).sort((a, b) => a.promo_price - b.promo_price);
      const info = hits.length
        ? `<span class="hit">In promo: ${hits.map((h) => `${esc(h.supermarket)} ${eur.format(h.promo_price)} (-${Math.round(h.discount_pct)}%)`).join(", ")}</span>`
        : "Niet in promo op deze dag";
      return `<li class="row" data-fav="${esc(f)}"><div class="grow"><div>${esc(f)}</div><div class="small">${info}</div></div>
        <button class="ibtn on" data-unfav aria-label="Niet meer volgen">★</button></li>`;
    }).join("") : `<li class="status">Nog geen favorieten.</li>`;
  }
  $("favList").addEventListener("click", (e) => {
    if (e.target.matches("[data-unfav]")) toggleFav(e.target.closest(".row").dataset.fav);
  });

  // ---------- Mijn profiel ----------
  const knownStores = ["Albert Heijn", "Aldi", "Carrefour", "Colruyt", "Delhaize", "Intermarché", "Lidl", "Okay", "Spar"];
  function saveProfile() { store.set("profile", profile); renderAll(); }
  function renderProfile() {
    $("profName").value = profile.name || "";
    const names = [...new Set(knownStores.concat(allStores()))].sort();
    $("profStores").innerHTML = names.map((n) => `<label><input type="checkbox" value="${esc(n)}" ${profile.stores.includes(n) ? "checked" : ""}> ${esc(n)}</label>`).join("");
    $("profOnlyMine").checked = !!profile.onlyMine;
  }
  $("profName").addEventListener("change", (e) => { profile.name = e.target.value.trim(); store.set("profile", profile); });
  $("profStores").addEventListener("change", () => {
    profile.stores = [...$("profStores").querySelectorAll("input:checked")].map((i) => i.value); saveProfile();
  });
  $("profOnlyMine").addEventListener("change", (e) => { profile.onlyMine = e.target.checked; saveProfile(); });
  $("resetAll").onclick = () => {
    ["list", "favs", "profile"].forEach((k) => localStorage.removeItem("df_" + k));
    shopList = []; favs = []; profile = { name: "", stores: [], onlyMine: false }; renderAll();
  };

  // ---------- navigatie ----------
  const views = ["radar", "list", "favs", "profile"];
  function show(v) {
    if (!views.includes(v)) v = "radar";
    views.forEach((x) => ($("view-" + x).hidden = x !== v));
    document.querySelectorAll(".bottomnav button").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
    if (location.hash.slice(1) !== v) history.replaceState(null, "", "#" + v);
    window.scrollTo(0, 0);
  }
  document.querySelector(".bottomnav").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-view]"); if (b) show(b.dataset.view);
  });

  function renderAll() { renderRadar(); renderList(); renderFavs(); renderProfile(); }

  renderDate();
  show(location.hash.slice(1));
  load();
})();
