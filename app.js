(function(){
  "use strict";

  /* ---------------- Supabase config ---------------- */
  /* Vul hier je eigen Supabase-projectgegevens in (Project Settings → API). */
  /* Discount Freddy: de sleutels staan in config.js (window.DF_CONFIG). */
  const CFG = window.DF_CONFIG || {};
  const SUPABASE_URL = (CFG.SUPABASE_URL || "").trim();
  const SUPABASE_ANON_KEY = (CFG.SUPABASE_ANON_KEY || "").trim();

  /* ---------------- Icons ---------------- */
  const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';

  const CATEGORY_LABELS = {
    bread: "Brood & bakkerij", dairy: "Zuivel", meat: "Vlees & vis",
    produce: "Groenten & fruit", drinks: "Dranken", snacks: "Snacks & koek",
    household: "Was & schoonmaak", frozen: "Diepvries & kant-en-klaar"
  };
  const CATEGORY_ORDER = ["bread","dairy","meat","produce","drinks","snacks","household","frozen"];
  CATEGORY_LABELS.other = "Overige boodschappen";

  /* ---------------- Quiz questions (6 options incl. "Geen voorkeur") ---------------- */
  const QUESTIONS = [
    { cat:"bread", title:"Wat koop je het vaakst bij brood?",
      opts:["Wit stokbrood","Volkoren sneetjesbrood","Croissants","Donuts","Pistolets"] },
    { cat:"dairy", title:"Welk zuivelproduct staat altijd op je lijstje?",
      opts:["Halfvolle melk","Griekse yoghurt","Belgische kaas","Boter","Roomkaas"] },
    { cat:"meat", title:"Wat ligt meestal in je vleesmand?",
      opts:["Kipfilet","Gehakt","Spek / charcuterie","Zalmfilet","Garnalen"] },
    { cat:"produce", title:"Hoe koop je meestal groenten & fruit?",
      opts:["Tomaten","Appels / peren","Bananen","Sla / slaatjes","Diepvriesgroenten"] },
    { cat:"drinks", title:"Wat staat het vaakst in je winkelkar bij dranken?",
      opts:["Cola / frisdrank","Bronwater","Bier","Wijn","Koffie / thee"] },
    { cat:"snacks", title:"Welke snack kan je niet laten liggen?",
      opts:["Chips","Chocolade","Koekjes","Noten","Snoep"] },
    { cat:"household", title:"Welk onderhoudsproduct koop je het vaakst?",
      opts:["Wasmiddel","Afwasmiddel","Allesreiniger","Toiletpapier","Vaatwastabletten"] },
    { cat:"frozen", title:"Wat ligt meestal in je diepvries of als kant-en-klaar?",
      opts:["Pizza","Frieten","Kant-en-klare maaltijden","IJs","Diepvries groenten/vis"] }
  ];
  const TOTAL_Q = QUESTIONS.length;
  const SECONDS_PER_Q = 10; // 8 x 10s = 80s total

  /* ---------------- Winkels (echte promo's komen uit Supabase: promotion_ranking) ---------------- */
  const STORE_META = {
    "aldi":         { url:"https://www.aldi.be/aanbiedingen.html" },
    "lidl":         { url:"https://www.lidl.be/c/nl-BE/store/acties-deze-week/a10082242" },
    "delhaize":     { url:"https://www.delhaize.be/nl/promos" },
    "carrefour":    { url:"https://www.carrefour.be/nl/promoties" },
    "albert heijn": { url:"https://www.ah.be/bonus" },
    "colruyt":      { url:"https://www.colruyt.be/nl/promoties" }
  };
  function storeUrl(name){
    const m = STORE_META[String(name || "").toLowerCase()];
    return m ? m.url : "#";
  }

  /* Live data voor de gekozen dag */
  let livePromos = [];     // [{store, name, cat, old, nw, pct, unit, type, url, until}]
  let liveDayKey = null;   // "YYYY-MM-DD" waarvoor livePromos geladen is
  let liveLoading = null;  // lopende Promise
  let liveError = "";

  /* ---------------- Known products -> category (for auto-detect + suggestions) ---------------- */
  const KNOWN_PRODUCTS = [];
  QUESTIONS.forEach(q => { q.opts.forEach(o => KNOWN_PRODUCTS.push({ name:o, cat:q.cat })); });

  const KEYWORD_CATEGORY = [
    [/diepvries|pizza|friet|frieten|kroket|maaltijd|lasagne|\bijs\b|ijsje|roomijs|kant-en-klaar/i, "frozen"],
    [/wasmiddel|afwasmiddel|allesreiniger|toiletpapier|keukenrol|vaatwas|schoonmaak|wasverzachter|douche|shampoo|tandpasta|zeep|luier|deo/i, "household"],
    [/brood|stokbrood|baguette|croissant|donut|pistolet|bakkerij|wafel|sandwich|ciabatta|pain/i, "bread"],
    [/melk|yoghurt|kaas|boter|room|zuivel|platte kaas|skyr|pudding|eieren|\bei\b|mozzarella|gouda|emmental|brie|camembert/i, "dairy"],
    [/kip|gehakt|vlees|spek|charcuterie|zalm|\bvis\b|kabeljauw|tonijn|garnaal|garnalen|hamburger|worst|ham\b|steak|filet|varken|rund|kalkoen|scampi|salami|paté/i, "meat"],
    [/tomaat|tomaten|appel|peer|peren|banaan|bananen|\bsla\b|slaatje|groente|fruit|aardappel|wortel|ui\b|uien|paprika|komkommer|druif|druiven|aardbei|sinaas|mandarijn|citroen|avocado|champignon|prei|courgette|broccoli|bloemkool|spinazie|kiwi|ananas|mango|witloof/i, "produce"],
    [/cola|frisdrank|water|bier|pils|wijn|cava|prosecco|champagne|koffie|thee|drank|\bjus\b|sap|limonade|tonic|energy/i, "drinks"],
    [/chips|chocolade|praline|koek|biscuit|noot|noten|snoep|snack|chips|cracker|nootjes|gummi|reep/i, "snacks"]
  ];

  function detectCategory(name){
    const n = name.trim().toLowerCase();
    if (!n) return "other";
    for (const kp of KNOWN_PRODUCTS){
      const kn = kp.name.toLowerCase();
      if (kn === n || kn.includes(n) || n.includes(kn)) return kp.cat;
    }
    for (const pair of KEYWORD_CATEGORY){
      if (pair[0].test(n)) return pair[1];
    }
    return "other";
  }

  function buildProductDatalist(){
    const dl = el("product-suggestions");
    if (!dl) return;
    const seen = new Set();
    let html = "";
    KNOWN_PRODUCTS.forEach(kp => {
      const key = kp.name.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      html += '<option value="' + esc(kp.name) + '"></option>';
    });
    dl.innerHTML = html;
  }

  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  /* ---------------- State ---------------- */
  let qIndex = 0;
  let answers = []; // [{cat, products:[]}]
  let timerHandle = null;
  let segmentStart = 0;
  let coords = null; // GPS coords, when granted
  let supabase = null, uid = null, userEmail = null;
  let authMode = "login"; // login | signup
  let draftItems = []; // for new list form

  const emptyProfile = () => ({ quizDone:false, answeredCats:[], answeredProducts:[], homeAddress:"", workAddress:"", favorites:[] });
  let profile = emptyProfile();
  let selectedDate = defaultShoppingDay();
  let locMode = "gps"; // gps|home|work|tohome|towork
  let pendingAddrField = null; // "home" | "work" while editing in modal

  const el = (id) => document.getElementById(id);
  const screens = {
    auth: el("screen-auth"), intro: el("screen-intro"), locating: el("screen-locating"), quiz: el("screen-quiz"),
    results: el("screen-results"), lists: el("screen-lists"), favs: el("screen-favs"), profile: el("screen-profile")
  };
  const NAV = { radar: "bn-radar", lists: "bn-lists", favs: "bn-favs", profile: "bn-profile" };

  function showOnboardingScreen(name){
    el("app-shell").style.display = "none";
    el("bottom-nav").style.display = "none";
    Object.values(screens).forEach(s => s.classList.remove("active"));
    screens[name].classList.add("active");
    window.scrollTo(0,0);
  }

  function showApp(which){
    if (!NAV[which]) which = "radar";
    currentView = which;
    Object.values(screens).forEach(s => s.classList.remove("active"));
    el("app-shell").style.display = "block";
    el("bottom-nav").style.display = "flex";
    Object.keys(NAV).forEach(k => el(NAV[k]).classList.toggle("active", k === which));
    if (which === "lists"){
      screens.lists.classList.add("active");
      refreshListsUI();
    } else if (which === "favs"){
      screens.favs.classList.add("active");
      renderFavs();
    } else if (which === "profile"){
      screens.profile.classList.add("active");
      renderProfileScreen();
    } else {
      screens.results.classList.add("active");
      renderResultsFromProfile();
    }
    window.scrollTo(0,0);
  }
  let currentView = "radar";

  /* ---------------- Geolocation ---------------- */
  function requestLocation(onDone){
    el("loc-status").textContent = "";
    if (!("geolocation" in navigator)){
      coords = null;
      el("loc-status").textContent = "Locatie niet beschikbaar in deze browser.";
      setTimeout(onDone, 500);
      return;
    }
    let settled = false;
    const finish = () => { if (settled) return; settled = true; onDone(); };
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        el("loc-status").textContent = "Locatie gevonden.";
        setTimeout(finish, 400);
      },
      () => {
        coords = null;
        el("loc-status").textContent = "Geen locatie gedeeld — ranking zonder afstand.";
        setTimeout(finish, 400);
      },
      { timeout: 6000, maximumAge: 300000 }
    );
  }

  /* ---------------- Onboarding flow ---------------- */
  function startLocating(){
    showOnboardingScreen("locating");
    requestLocation(() => startQuiz());
  }

  function startQuiz(){
    qIndex = 0;
    answers = [];
    showOnboardingScreen("quiz");
    renderQuestion();
  }

  function renderQuestion(){
    const q = QUESTIONS[qIndex];
    el("qnum").textContent = "VRAAG " + (qIndex+1) + " / " + TOTAL_Q;
    el("qtitle").textContent = q.title;
    const opts = el("options");
    opts.innerHTML = "";
    const current = answers[qIndex] || { cat: null, products: [] };

    const allLabels = q.opts.concat(["Geen voorkeur"]);
    allLabels.forEach((label) => {
      const isNone = (label === "Geen voorkeur");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "opt" + (current.products.includes(label) ? " selected" : "");
      btn.innerHTML = '<span class="box">' + CHECK + '</span><span>' + esc(label) + '</span>';
      btn.addEventListener("click", () => toggleOption(label, isNone, q.cat));
      opts.appendChild(btn);
    });
    runTimer();
  }

  function toggleOption(label, isNone, cat){
    if (!answers[qIndex]) answers[qIndex] = { cat: null, products: [] };
    const a = answers[qIndex];
    if (isNone){
      a.products = a.products.includes("Geen voorkeur") ? [] : ["Geen voorkeur"];
      a.cat = a.products.length ? "none" : null;
    } else {
      a.products = a.products.filter(p => p !== "Geen voorkeur");
      if (a.products.includes(label)) a.products = a.products.filter(p => p !== label);
      else a.products.push(label);
      a.cat = a.products.length ? cat : null;
    }
    renderQuestion();
  }

  function runTimer(){
    segmentStart = Date.now();
    if (timerHandle) clearInterval(timerHandle);
    timerHandle = setInterval(() => {
      const elapsed = (Date.now() - segmentStart) / 1000;
      const remaining = Math.max(0, SECONDS_PER_Q - elapsed);
      el("qtimer").textContent = Math.ceil(remaining) + "s";
      const within = Math.min(1, elapsed / SECONDS_PER_Q);
      el("progress-fill").style.width = (((qIndex + within) / TOTAL_Q) * 100) + "%";
      if (remaining <= 0){
        clearInterval(timerHandle);
        advance();
      }
    }, 100);
  }

  function advance(){
    if (timerHandle) clearInterval(timerHandle);
    qIndex++;
    if (qIndex >= TOTAL_Q){
      el("progress-fill").style.width = "100%";
      finishOnboarding();
    } else {
      renderQuestion();
    }
  }

  function finishQuizNow(){
    if (timerHandle) clearInterval(timerHandle);
    finishOnboarding();
  }

  function collectAnsweredCats(){
    const cats = [];
    answers.forEach(a => { if (a && a.cat && a.cat !== "none") cats.push(a.cat); });
    return cats;
  }

  function collectAnsweredProducts(){
    const list = [];
    answers.forEach(a => {
      if (a && a.cat && a.cat !== "none"){
        a.products.forEach(p => { if (p !== "Geen voorkeur") list.push({ product:p, cat:a.cat }); });
      }
    });
    return list;
  }

  /* Producten uit de vragenlijst komen automatisch bij de favorieten (zonder dubbels). */
  function addQuizProductsToFavs(){
    profile.favorites = profile.favorites || [];
    const have = new Set(profile.favorites.map(f => String(f).toLowerCase()));
    let added = 0;
    (profile.answeredProducts || []).forEach(e => {
      const name = e && e.product ? String(e.product).trim() : "";
      if (!name || name === "Geen voorkeur" || have.has(name.toLowerCase())) return;
      profile.favorites.push(name);
      have.add(name.toLowerCase());
      added++;
    });
    if (uid){ try{ localStorage.setItem("df-quizfavs-" + uid, "1"); } catch(e){} }
    return added;
  }

  async function finishOnboarding(){
    profile.answeredCats = collectAnsweredCats();
    profile.answeredProducts = collectAnsweredProducts();
    addQuizProductsToFavs();
    profile.quizDone = true;
    if (coords) locMode = "gps";
    await saveProfile();
    enterApp("radar");
  }

  function skipOnboardingEntirely(){
    profile.quizDone = true;
    profile.answeredCats = [];
    profile.answeredProducts = [];
    saveProfile();
    enterApp("radar");
  }

  function enterApp(which){
    updateLocBtnLabel();
    updateDayButtons();
    showApp(which);
  }

  /* ---------------- Day picker (‹ datum ›, standaard vandaag) ---------------- */
  function todayNoon(){ const d = new Date(); d.setHours(12,0,0,0); return d; }
  /* Standaarddag: vandaag, tenzij alle winkels al dicht zijn.
     Aanname (geen openingsuren in de data): supermarkten sluiten om 20:00 en zijn op zondag dicht.
     Na 20:00 of op zondag springt de kiezer naar de eerstvolgende open dag. */
  function defaultShoppingDay(){
    const CLOSING_HOUR = 20;
    const now = new Date();
    const d = todayNoon();
    if (now.getHours() >= CLOSING_HOUR || d.getDay() === 0) d.setDate(d.getDate() + 1);
    while (d.getDay() === 0) d.setDate(d.getDate() + 1);
    return d;
  }
  function ymd(d){
    return d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0") + "-" + String(d.getDate()).padStart(2,"0");
  }
  function dayDate(){ return selectedDate; }
  function dayLabel(){
    const diff = Math.round((selectedDate - todayNoon()) / 86400000);
    if (diff === 0) return "Vandaag";
    if (diff === 1) return "Morgen";
    if (diff === -1) return "Gisteren";
    return selectedDate.toLocaleDateString("nl-BE", { weekday:"short", day:"2-digit", month:"2-digit" });
  }
  function updateDayButtons(){
    el("day-label").textContent = dayLabel();
    el("day-date-input").value = ymd(selectedDate);
  }
  function setDay(d){
    selectedDate = d;
    updateDayButtons();
    rerenderCurrentView();
  }
  function shiftDay(n){
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + n);
    setDay(d);
  }
  function rerenderCurrentView(){
    if (el("app-shell").style.display === "none") return;
    if (currentView === "lists") refreshListsUI();
    else if (currentView === "favs") renderFavs();
    else if (currentView === "radar") renderResultsFromProfile();
  }

  /* ---------------- Location picker ---------------- */
  function locLabel(){
    if (locMode === "gps") return "Mijn locatie";
    if (locMode === "home") return profile.homeAddress ? "Thuis" : "Thuisadres";
    if (locMode === "work") return profile.workAddress ? "Werk" : "Werkadres";
    if (locMode === "tohome") return "Onderweg naar huis";
    if (locMode === "towork") return "Onderweg naar werk";
    return "Mijn locatie";
  }
  function updateLocBtnLabel(){
    el("loc-btn-label").textContent = locLabel();
  }

  function openLocModal(){
    el("home-sub").textContent = profile.homeAddress ? profile.homeAddress : "nog niet ingesteld";
    el("work-sub").textContent = profile.workAddress ? profile.workAddress : "nog niet ingesteld";
    el("addr-form-wrap").innerHTML = "";
    pendingAddrField = null;
    el("loc-modal").querySelectorAll(".modal-opt").forEach(b => b.classList.toggle("active", b.dataset.mode === locMode));
    el("btn-logout").textContent = "Uitloggen" + (userEmail ? " (" + userEmail + ")" : "");
    el("loc-modal").style.display = "flex";
  }
  function closeLocModal(){ el("loc-modal").style.display = "none"; }

  function renderAddrForm(kind){
    pendingAddrField = kind;
    const existing = kind === "home" ? profile.homeAddress : profile.workAddress;
    const label = kind === "home" ? "Jouw thuisadres" : "Jouw werkadres";
    el("addr-form-wrap").innerHTML =
      '<div class="addr-form">' +
        '<label class="field-label">' + label + '</label>' +
        '<input type="text" id="addr-input" placeholder="Straat, nummer, gemeente" value="' + esc(existing || "") + '">' +
        '<button class="primary" id="addr-save-btn" type="button" style="padding:11px;">Opslaan & gebruiken</button>' +
      '</div>';
    el("addr-save-btn").addEventListener("click", async () => {
      const val = el("addr-input").value.trim();
      if (!val) return;
      if (kind === "home") profile.homeAddress = val; else profile.workAddress = val;
      await saveProfile();
      locMode = kind;
      updateLocBtnLabel();
      renderResultsFromProfile();
      closeLocModal();
    });
  }

  function chooseLocMode(mode){
    if (mode === "home" && !profile.homeAddress){ renderAddrForm("home"); return; }
    if (mode === "work" && !profile.workAddress){ renderAddrForm("work"); return; }
    if (mode === "tohome" && !profile.homeAddress){ renderAddrForm("home"); return; }
    if (mode === "towork" && !profile.workAddress){ renderAddrForm("work"); return; }
    locMode = mode;
    if (mode === "gps" && !coords){
      el("addr-form-wrap").innerHTML = '<div class="loc-status" style="margin:4px 0 8px;">Locatie opvragen…</div>';
      requestLocation(() => {
        updateLocBtnLabel();
        renderResultsFromProfile();
        closeLocModal();
      });
      return;
    }
    updateLocBtnLabel();
    renderResultsFromProfile();
    closeLocModal();
  }

  /* ---------------- Live promo's laden ---------------- */
  function hasUsableLocation(){
    if (locMode === "gps") return !!coords;
    if (locMode === "home" || locMode === "tohome") return !!profile.homeAddress;
    if (locMode === "work" || locMode === "towork") return !!profile.workAddress;
    return false;
  }

  async function loadLiveData(){
    const key = ymd(selectedDate);
    if (liveDayKey === key && !liveError) return;
    if (liveLoading && liveLoading.key === key) return liveLoading.p;
    const p = (async () => {
      liveError = "";
      if (!supabase){ livePromos = []; liveDayKey = key; return; }
      try{
        const { data, error } = await supabase
          .from("promotion_ranking")
          .select("product,category,promo_type,regular_price,promo_price,unit,valid_until,url,supermarket,discount_pct")
          .lte("valid_from", key)
          .gte("valid_until", key)
          .order("discount_pct", { ascending:false })
          .limit(3000);
        if (error) throw error;
        if (ymd(selectedDate) !== key) return;
        livePromos = (data || []).map(r => {
          const old = Number(r.regular_price), nw = Number(r.promo_price);
          return {
            store: r.supermarket, name: r.product,
            cat: (r.category && CATEGORY_LABELS[r.category]) ? r.category : detectCategory(r.product || ""),
            old, nw, pct: old > 0 ? Math.round((1 - nw/old) * 100) : 0,
            unit: r.unit || "", type: r.promo_type || "", url: r.url || "", until: r.valid_until
          };
        });
        liveDayKey = key;
        addLiveProductsToDatalist();
      } catch(e){
        liveError = "De promo's konden niet geladen worden. Probeer later opnieuw.";
        livePromos = [];
      }
    })();
    liveLoading = { key, p };
    try { await p; } finally { if (liveLoading && liveLoading.key === key) liveLoading = null; }
  }

  function addLiveProductsToDatalist(){
    const dl = el("product-suggestions");
    if (!dl) return;
    const seen = new Set(Array.from(dl.options).map(o => o.value.toLowerCase()));
    let html = "";
    let n = 0;
    livePromos.forEach(p => {
      const k = (p.name || "").toLowerCase();
      if (!k || seen.has(k) || n > 400) return;
      seen.add(k); n++;
      html += '<option value="' + esc(p.name) + '"></option>';
    });
    dl.insertAdjacentHTML("beforeend", html);
  }

  /* ---------------- Zoeksuggesties terwijl je typt (zoals Google) ---------------- */
  const BASE_PRODUCTS = ("Melk,Halfvolle melk,Volle melk,Yoghurt,Griekse yoghurt,Platte kaas,Kaas,Gouda,Emmental,Mozzarella,Brie,Camembert,Feta,Parmezaan,Geraspte kaas,Boter,Margarine,Room,Kookroom,Slagroom,Eieren,Pudding,Skyr,Chocolademelk," +
    "Brood,Stokbrood,Volkoren brood,Pistolets,Croissants,Koffiekoeken,Wafels,Pannenkoeken,Beschuit,Toast,Wraps,Pita," +
    "Kipfilet,Kippenbouten,Kip,Gehakt,Varkensgehakt,Rundsgehakt,Biefstuk,Steak,Spek,Spekblokjes,Hamburgers,Worsten,Chipolata,Ham,Gekookte ham,Salami,Paté,Kalkoen,Varkenshaasje,Kotelet,Zalm,Zalmfilet,Kabeljauw,Tonijn,Garnalen,Scampi,Vissticks,Mosselen," +
    "Tomaten,Komkommer,Paprika,Sla,Ijsbergsla,Wortelen,Uien,Look,Aardappelen,Broccoli,Bloemkool,Courgette,Champignons,Prei,Spinazie,Witloof,Avocado,Appels,Peren,Bananen,Druiven,Aardbeien,Sinaasappels,Mandarijnen,Citroenen,Kiwi,Ananas,Mango,Blauwe bessen,Frambozen,Meloen,Salade," +
    "Pasta,Spaghetti,Penne,Lasagne,Rijst,Couscous,Noedels,Bloem,Suiker,Olijfolie,Olie,Azijn,Mayonaise,Ketchup,Mosterd,Pastasaus,Tomatensaus,Soep,Bouillon,Ontbijtgranen,Cornflakes,Muesli,Havermout,Choco,Confituur,Honing,Pindakaas,Speculoospasta," +
    "Cola,Frisdrank,Limonade,Bronwater,Bruiswater,Water,Fruitsap,Sinaasappelsap,Appelsap,Ice tea,Energy drink,Bier,Pils,Speciaalbier,Wijn,Rode wijn,Witte wijn,Rosé,Cava,Prosecco,Champagne,Koffie,Koffiebonen,Koffiecapsules,Thee," +
    "Chips,Chocolade,Pralines,Koekjes,Speculoos,Noten,Nootjes,Snoep,Chocoladerepen,Crackers,Popcorn,Gummies,Drop," +
    "Wasmiddel,Wasverzachter,Afwasmiddel,Vaatwastabletten,Allesreiniger,Toiletpapier,Keukenrol,Zakdoeken,Vuilniszakken,Shampoo,Douchegel,Zeep,Tandpasta,Tandenborstel,Deodorant,Luiers,Vochtige doekjes,Scheermesjes," +
    "Pizza,Frieten,Diepvriesfrieten,Kroketten,IJs,Roomijs,Diepvriesgroenten,Kant-en-klare maaltijden,Lasagne,Bami,Nasi,Kattenvoer,Hondenvoer").split(",");
  const SUGGEST_STOP = new Set(("voor,met,zonder,van,per,stuks,stuk,pack,gram,liter,flessen,fles,blik,blikken,doos,pak,zak,variant,diverse,verschillende,smaken,soorten,assortiment,keuze,naar,mini,maxi,extra,plus,nieuw,bio,the,and,original,classic,zero,light,lidl,aldi,delhaize,carrefour,colruyt").split(","));
  let suggestIndex = null, suggestIndexKey = null;

  function buildSuggestIndex(){
    const key = String(liveDayKey) + ":" + livePromos.length + ":" + (profile.favorites || []).length;
    if (suggestIndex && suggestIndexKey === key) return suggestIndex;
    const map = new Map(); // lower -> {name, count, kind}
    const add = (name, kind) => {
      name = String(name || "").trim();
      if (!name || name === "Geen voorkeur") return;
      const k = name.toLowerCase();
      if (!map.has(k)) map.set(k, { name, kind, count: 0, lower: k });
    };
    BASE_PRODUCTS.forEach(n => add(n, 0));
    KNOWN_PRODUCTS.forEach(kp => add(kp.name, 0));
    (profile.favorites || []).forEach(f => add(f, 0));
    // Woorden die vaak in de promo's voorkomen (bv. merken of producttypes)
    const wordCount = new Map();
    livePromos.forEach(p => {
      const seen = new Set();
      String(p.name || "").split(/[^A-Za-zÀ-ÿ'-]+/).forEach(w => {
        const lw = w.toLowerCase();
        if (lw.length < 4 || SUGGEST_STOP.has(lw) || seen.has(lw)) return;
        seen.add(lw);
        const e = wordCount.get(lw) || { w, n: 0 };
        e.n++; wordCount.set(lw, e);
      });
    });
    wordCount.forEach(e => { if (e.n >= 3) add(e.w.charAt(0).toUpperCase() + e.w.slice(1).toLowerCase(), 0); });
    // Tel per suggestie in hoeveel promo's ze voorkomt
    map.forEach(item => { item.count = livePromos.reduce((n, p) => n + (matchesWanted(p.name, [item.name]) ? 1 : 0), 0); });
    // Volledige promonamen als extra suggesties
    livePromos.forEach(p => add(p.name, 1));
    map.forEach(item => { if (item.kind === 1 && !item.count) item.count = 1; });
    suggestIndex = Array.from(map.values());
    suggestIndexKey = key;
    return suggestIndex;
  }

  function getSuggestions(query, limit){
    const q = String(query || "").trim().toLowerCase();
    const idx = buildSuggestIndex();
    if (!q){
      return idx.filter(i => i.kind === 0 && i.count > 0).sort((a,b) => b.count - a.count).slice(0, limit);
    }
    const scored = [];
    idx.forEach(i => {
      let m;
      if (i.lower.startsWith(q)) m = 0;
      else if (i.lower.split(/[^a-zà-ÿ0-9]+/).some(w => w.startsWith(q))) m = 1;
      else if (q.length >= 3 && i.lower.includes(q)) m = 2;
      else return;
      if (i.lower === q) return;
      scored.push({ i, m });
    });
    scored.sort((a,b) => (a.m - b.m) || (a.i.kind - b.i.kind) || (b.i.count - a.i.count) || (a.i.name.length - b.i.name.length));
    return scored.slice(0, limit).map(x => x.i);
  }

  function attachAutocomplete(input, onPick){
    if (!input) return;
    input.removeAttribute("list");
    const wrap = input.parentNode;
    wrap.classList.add("ac-wrap");
    const box = document.createElement("div");
    box.className = "ac-box";
    box.setAttribute("role", "listbox");
    box.style.display = "none";
    wrap.appendChild(box);
    let items = [], active = -1, loadingTried = false;

    const hl = (name, q) => {
      if (!q) return esc(name);
      const i = name.toLowerCase().indexOf(q);
      if (i < 0) return esc(name);
      return esc(name.slice(0, i)) + "<strong>" + esc(name.slice(i, i + q.length)) + "</strong>" + esc(name.slice(i + q.length));
    };
    const close = () => { box.style.display = "none"; active = -1; };
    const render = () => {
      const q = input.value.trim().toLowerCase();
      items = getSuggestions(q, 8);
      if (!items.length){ close(); return; }
      box.innerHTML = (q ? "" : '<div class="ac-head">Vaak in promo</div>') + items.map((it, n) =>
        '<div class="ac-item' + (n === active ? " active" : "") + '" role="option" data-n="' + n + '">' +
        '<span class="ac-name">' + hl(it.name, q) + '</span>' +
        (it.count && it.kind === 0 ? '<span class="ac-count">' + it.count + ' promo' + (it.count === 1 ? "" : "'s") + '</span>' : "") +
        '</div>').join("");
      box.style.display = "block";
    };
    const pick = (n) => {
      const it = items[n];
      if (!it) return;
      input.value = it.name;
      close();
      onPick(it.name);
    };
    const ensureData = () => {
      if (livePromos.length || loadingTried) return;
      loadingTried = true;
      Promise.resolve(loadLiveData()).then(() => { if (document.activeElement === input) render(); }).catch(() => {});
    };
    input.addEventListener("focus", () => { ensureData(); render(); });
    input.addEventListener("input", () => { active = -1; render(); });
    input.addEventListener("blur", () => setTimeout(close, 150));
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && active < 0) close();
      if (box.style.display === "none") return;
      if (e.key === "ArrowDown"){ e.preventDefault(); active = Math.min(items.length - 1, active + 1); render(); }
      else if (e.key === "ArrowUp"){ e.preventDefault(); active = Math.max(-1, active - 1); render(); }
      else if (e.key === "Enter" && active >= 0){ e.preventDefault(); e.stopImmediatePropagation(); pick(active); }
      else if (e.key === "Escape"){ close(); }
    }, true);
    box.addEventListener("mousedown", (e) => {
      const itEl = e.target.closest(".ac-item");
      if (!itEl) return;
      e.preventDefault();
      pick(Number(itEl.getAttribute("data-n")));
    });
  }

  /* ---------------- Product matching ---------------- */
  function wordsOf(str){
    return String(str || "").toLowerCase().split(/[^a-z0-9à-ÿ]+/i)
      .filter(w => w.length >= 3 && w !== "geen" && w !== "voorkeur")
      .map(w => (w.length > 5 ? w.replace(/(en|s)$/,"") : w));
  }
  function matchesWanted(promoName, wanted){
    const n = String(promoName || "").toLowerCase();
    return wanted.some(w => {
      const ws = wordsOf(w);
      return ws.length && ws.some(x => n.includes(x));
    });
  }
  function promosForProduct(name){
    return livePromos.filter(p => matchesWanted(p.name, [name])).sort((a,b) => b.pct - a.pct);
  }

  /* ---------------- Scoring op echte promo's ---------------- */
  function computeStoreRanking(answeredCats, wanted){
    wanted = wanted || [];
    const cats = [...new Set((answeredCats || []).filter(c => c && c !== "other" && c !== "none"))];
    const byStore = {};
    livePromos.forEach(p => { (byStore[p.store] = byStore[p.store] || []).push(p); });
    const ranked = Object.keys(byStore).map(name => {
      const all = byStore[name].slice().sort((a,b) => b.pct - a.pct);
      const nameHits = wanted.length ? all.filter(p => matchesWanted(p.name, wanted)) : [];
      const catHits = cats.length ? all.filter(p => cats.includes(p.cat)) : all;
      const seen = new Set();
      let relevant = nameHits.concat(catHits).filter(p => { const k = p.name + "|" + p.nw; if (seen.has(k)) return false; seen.add(k); return true; });
      const hasRelevant = relevant.length > 0;
      if (!hasRelevant) relevant = all;
      const coverage = cats.length ? cats.filter(c => all.some(p => p.cat === c)).length / cats.length : 1;
      const avgDiscount = relevant.length ? Math.round(relevant.reduce((s,p) => s + p.pct, 0) / relevant.length) : 0;
      const finalScore =
        coverage * 50 +
        Math.min(avgDiscount, 60) / 60 * 30 +
        (hasRelevant ? Math.min(relevant.length, 20) / 20 * 20 : 0) +
        Math.min(nameHits.length, 5) * 2;
      return { key: name.toLowerCase(), name, url: storeUrl(name), all, relevant, nameHits: nameHits.length, avgDiscount, finalScore };
    });
    ranked.sort((a,b) => b.finalScore - a.finalScore);
    return ranked;
  }

  function wantedFromProfile(){
    const all = (profile.answeredProducts || []).map(e => e.product).concat(profile.favorites || []);
    const seen = new Set();
    return all.filter(p => { const k = String(p).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  }

  async function renderResultsFromProfile(){
    const answeredCats = profile.answeredCats || [];
    const list = el("store-list");
    if (liveDayKey !== ymd(selectedDate)) list.innerHTML = '<div class="empty-state">Promo\'s laden…</div>';
    await loadLiveData();
    if (currentView !== "radar") return;
    const ranked = computeStoreRanking(answeredCats, wantedFromProfile());
    const maxScore = (ranked[0] && ranked[0].finalScore) || 1;
    renderResults(ranked, maxScore, answeredCats);
  }

  function renderResults(ranked, maxScore, answeredCats){
    const uniqueCats = [...new Set(answeredCats)];
    const answeredCount = uniqueCats.length;
    el("results-sub").textContent =
      "PROMO'S VOOR " + dayLabel().toUpperCase() + " · " + (answeredCount ? (answeredCount + " VOORKEUREN") : "GEEN VOORKEUREN") + " · " + livePromos.length + " PROMO'S";

    const recap = el("category-recap");
    recap.innerHTML = "";
    if (uniqueCats.length === 0){
      recap.innerHTML = '<span class="recap-chip">Geen specifieke voorkeuren opgegeven</span>';
    } else {
      uniqueCats.forEach(cat => {
        const chip = document.createElement("span");
        chip.className = "recap-chip";
        chip.textContent = CATEGORY_LABELS[cat] || cat;
        recap.appendChild(chip);
      });
    }

    const list = el("store-list");
    if (liveError){ list.innerHTML = '<div class="empty-state">' + esc(liveError) + '</div>'; return; }
    if (!ranked.length){
      list.innerHTML = '<div class="empty-state">Nog geen promo\'s gevonden voor ' + esc(dayLabel().toLowerCase()) + '. De database wordt elke nacht automatisch bijgewerkt.</div>';
      return;
    }
    renderStoreCards(list, ranked, maxScore);
  }

  function promoItemHtml(p, storeLink, showStore){
    const href = p.url || storeLink;
    return '<a class="promo-item" href="' + esc(href) + '" target="_blank" rel="noopener">' +
      '<span class="promo-name"><span>' + (showStore ? '<span class="fav-store">' + esc(p.store) + '</span> ' : '') + esc(p.name) +
        (p.type ? ' <span class="promo-type-tag">' + esc(p.type) + '</span>' : '') +
        (p.unit ? '<span class="promo-unit">' + esc(p.unit) + '</span>' : '') + '</span></span>' +
      '<span class="promo-price">' + (p.old > p.nw ? '<span class="old-price">€' + p.old.toFixed(2) + '</span>' : '') +
        '<span class="new-price">€' + p.nw.toFixed(2) + '</span>' +
        (p.pct > 0 ? '<span class="discount-tag">-' + p.pct + '%</span>' : '') + '<span class="verify-arrow">↗</span></span>' +
      '</a>';
  }

  function renderStoreCards(container, items, maxScore){
    container.innerHTML = "";
    items.forEach((store, i) => {
      const pct = Math.round((store.finalScore / maxScore) * 100);
      const card = document.createElement("div");
      card.className = "store-card" + (i === 0 ? " rank-1" : "");
      const rest = store.all.filter(p => !store.relevant.includes(p));
      const full = store.relevant.concat(rest);
      const until = store.all.reduce((m,p) => (p.until && (!m || p.until > m)) ? p.until : m, "");
      const untilTxt = until ? (" · t/m " + new Date(until + "T12:00:00").toLocaleDateString("nl-BE", { day:"2-digit", month:"2-digit" })) : "";

      card.innerHTML =
        '<span class="rank-badge">#' + (i+1) + '</span>' +
        '<div class="store-row">' +
          '<div><div class="store-name">' + esc(store.name) + '</div>' +
          '<div class="store-meta">' + store.all.length + ' promo\'s' + (store.nameHits ? (' · ' + store.nameHits + ' van jouw producten') : '') + untilTxt + '</div></div>' +
          '<div class="match-score"><div class="match-pct">' + pct + '%</div><div class="match-label">MATCH</div></div>' +
        '</div>' +
        '<div class="match-bar"><div class="match-bar-fill" style="width:' + pct + '%"></div></div>' +
        '<div class="avg-discount">Gem. korting dit assortiment: <span class="num">-' + store.avgDiscount + '%</span></div>' +
        '<div class="promo-list"></div>' +
        (full.length > 3 ? '<button type="button" class="show-all-btn">Toon alle ' + full.length + ' promo\'s ▾</button>' : '') +
        '<a class="verify-link" href="' + esc(store.url) + '" target="_blank" rel="noopener">Bekijk de echte winkelfolder van ' + esc(store.name) + ' →</a>';

      const listEl = card.querySelector(".promo-list");
      const fill = (arr) => { listEl.innerHTML = arr.map(p => promoItemHtml(p, store.url, false)).join(""); };
      fill(full.slice(0,3));
      const btn = card.querySelector(".show-all-btn");
      if (btn){
        let open = false;
        btn.addEventListener("click", () => {
          open = !open;
          fill(open ? full : full.slice(0,3));
          btn.textContent = open ? "Toon minder ▴" : ("Toon alle " + full.length + " promo's ▾");
        });
      }
      container.appendChild(card);
    });
  }

  /* ---------------- Favoriete producten ---------------- */
  async function renderFavs(){
    const favs = profile.favorites || [];
    const container = el("favs-container");
    const status = el("favs-status");
    renderFavSuggestions();
    if (!favs.length){
      status.textContent = "";
      container.innerHTML = '<div class="empty-state">Nog geen favorieten. Voeg hierboven een product toe.</div>';
      return;
    }
    status.textContent = "Promo's voor " + dayLabel().toLowerCase() + " laden…";
    await loadLiveData();
    if (currentView !== "favs") return;
    status.textContent = liveError || ("Promo's voor " + dayLabel().toLowerCase());
    container.innerHTML = "";
    favs.forEach((fav, idx) => {
      const hits = promosForProduct(fav);
      const card = document.createElement("div");
      card.className = "list-card";
      card.innerHTML =
        '<div class="fav-head"><div class="lname">⭐ ' + esc(fav) + '</div>' +
        '<button type="button" class="fav-remove" aria-label="Verwijder ' + esc(fav) + '">×</button></div>' +
        '<div class="lmeta">' + (hits.length ? (hits.length + ' promo' + (hits.length === 1 ? '' : "'s") + ' gevonden') : 'Niet in promo op deze dag') + '</div>' +
        (hits.length ? '<div class="promo-list">' + hits.slice(0,5).map(p => promoItemHtml(p, storeUrl(p.store), true)).join("") + '</div>' : '');
      card.querySelector(".fav-remove").addEventListener("click", async () => {
        profile.favorites.splice(idx, 1);
        await saveProfile();
        renderFavs();
      });
      container.appendChild(card);
    });
  }

  function renderFavSuggestions(){
    const wrap = el("fav-suggest"), chips = el("fav-suggest-chips");
    const favsLower = (profile.favorites || []).map(f => f.toLowerCase());
    const opts = [...new Set((profile.answeredProducts || []).map(e => e.product))].filter(p => !favsLower.includes(p.toLowerCase()));
    if (!opts.length){ wrap.style.display = "none"; return; }
    wrap.style.display = "block";
    chips.innerHTML = "";
    opts.forEach(p => {
      const chip = document.createElement("button");
      chip.type = "button"; chip.className = "sg-chip"; chip.textContent = "+ " + p;
      chip.addEventListener("click", () => addFav(p));
      chips.appendChild(chip);
    });
  }

  async function addFav(name){
    name = String(name || "").trim();
    if (!name) return;
    profile.favorites = profile.favorites || [];
    if (profile.favorites.some(f => f.toLowerCase() === name.toLowerCase())) return;
    profile.favorites.unshift(name);
    const ok = await saveProfile();
    el("favs-status").textContent = ok ? "" : "Opslaan lukte niet — probeer opnieuw.";
    renderFavs();
  }

  /* ---------------- Mijn profiel ---------------- */
  function renderProfileScreen(){
    el("profile-email").textContent = userEmail ? ("INGELOGD ALS " + userEmail.toUpperCase()) : "";
    el("prof-home").value = profile.homeAddress || "";
    el("prof-work").value = profile.workAddress || "";
    el("profile-status").textContent = "";
    const cats = [...new Set(profile.answeredCats || [])];
    el("profile-prefs-meta").textContent = cats.length ? (cats.length + " categorieën uit je vragenlijst") : "Nog geen voorkeuren opgegeven";
    el("profile-cats").innerHTML = cats.map(c => '<span class="recap-chip">' + esc(CATEGORY_LABELS[c] || c) + '</span>').join("");
  }

  /* ---------------- Supabase auth + profile persistence ---------------- */
  function setAuthMode(mode){
    authMode = mode;
    el("auth-tab-login").classList.toggle("active", mode === "login");
    el("auth-tab-signup").classList.toggle("active", mode === "signup");
    el("btn-auth-submit").textContent = mode === "login" ? "Inloggen" : "Account aanmaken";
    el("auth-err").textContent = "";
    el("auth-msg").textContent = "";
  }

  async function handleAuthSubmit(){
    const email = el("auth-email").value.trim();
    const password = el("auth-password").value;
    el("auth-err").textContent = "";
    el("auth-msg").textContent = "";
    if (!email || !password){ el("auth-err").textContent = "Vul e-mail en wachtwoord in."; return; }
    if (password.length < 6){ el("auth-err").textContent = "Wachtwoord moet minstens 6 tekens zijn."; return; }
    if (!supabase){ el("auth-err").textContent = "De inlogservice is niet beschikbaar."; return; }
    el("btn-auth-submit").disabled = true;
    try{
      if (authMode === "login"){
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error){
          const m = error.message || "";
          el("auth-err").textContent = /not confirmed/i.test(m) ? "Je e-mailadres is nog niet bevestigd: klik eerst op de link in de bevestigingsmail."
            : /invalid login/i.test(m) ? "E-mail of wachtwoord klopt niet."
            : ("Inloggen mislukt: " + m);
        }
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
        if (error){
          el("auth-err").textContent = "Account aanmaken mislukt: " + error.message;
        } else if (data && data.user && !data.session){
          el("auth-msg").textContent = "Account aangemaakt! Bevestig via de mail die je kreeg, log dan hier in.";
          setAuthMode("login");
        }
      }
    } catch(e){
      el("auth-err").textContent = "Er ging iets mis. Probeer opnieuw.";
    }
    el("btn-auth-submit").disabled = false;
  }

  async function handleGoogleLogin(){
    el("auth-err").textContent = "";
    if (!supabase){ el("auth-err").textContent = "De inlogservice is niet beschikbaar (app nog niet gekoppeld)."; return; }
    el("btn-google").disabled = true;
    try{
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: location.origin + location.pathname }
      });
      if (error){
        el("auth-err").textContent = /provider is not enabled|Unsupported provider/i.test(error.message)
          ? "Inloggen met Google staat nog niet aan in Supabase."
          : ("Google-login mislukt: " + error.message);
        el("btn-google").disabled = false;
      }
    } catch(e){
      el("auth-err").textContent = "Google-login mislukt. Probeer opnieuw.";
      el("btn-google").disabled = false;
    }
  }

  async function handleLogout(){
    if (supabase) await supabase.auth.signOut();
  }

  async function loadProfile(){
    if (!supabase || !uid) return false;
    try{
      const { data, error } = await supabase.from("profiles").select("*").eq("id", uid).maybeSingle();
      if (!error && data){
        profile.quizDone = !!data.quiz_done;
        profile.answeredCats = Array.isArray(data.answered_cats) ? data.answered_cats : [];
        profile.answeredProducts = Array.isArray(data.answered_products) ? data.answered_products : [];
        profile.homeAddress = data.home_address || "";
        profile.workAddress = data.work_address || "";
        profile.favorites = Array.isArray(data.favorites) ? data.favorites : [];
        return true;
      }
    } catch(e){ /* no saved profile yet */ }
    return false;
  }

  async function saveProfile(){
    if (!supabase || !uid) return false;
    try{
      const { error } = await supabase.from("profiles").upsert({
        id: uid,
        quiz_done: profile.quizDone,
        answered_cats: profile.answeredCats,
        answered_products: profile.answeredProducts,
        home_address: profile.homeAddress,
        work_address: profile.workAddress,
        favorites: profile.favorites || [],
        updated_at: new Date().toISOString()
      });
      return !error;
    } catch(e){ return false; }
  }

  async function handleSession(session){
    if (!session || !session.user){
      uid = null; userEmail = null;
      profile = emptyProfile();
      closeLocModal();
      showOnboardingScreen("auth");
      return;
    }
    if (uid === session.user.id) return; // bv. token vernieuwd: niets veranderen
    profile = emptyProfile();
    uid = session.user.id;
    userEmail = session.user.email;
    const had = await loadProfile();
    // Bestaande profielen: quizproducten eenmalig overnemen als favorieten.
    let merged = false;
    try{ merged = localStorage.getItem("df-quizfavs-" + uid) === "1"; } catch(e){}
    if (had && profile.quizDone && !merged){
      if (addQuizProductsToFavs() > 0) await saveProfile();
    }
    if (had && profile.quizDone){
      enterApp("radar");
    } else {
      showOnboardingScreen("intro");
    }
  }

  async function initSupabase(){
    if (!window.supabase || typeof window.supabase.createClient !== "function"){
      el("auth-err").textContent = "Kon de inlogservice niet laden.";
      showOnboardingScreen("auth");
      return;
    }
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY){
      el("auth-err").textContent = "Deze app is nog niet gekoppeld aan een database (SUPABASE_URL/ANON_KEY ontbreken).";
      showOnboardingScreen("auth");
      return;
    }
    supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    supabase.auth.onAuthStateChange((_event, session) => { handleSession(session); });
    const { data } = await supabase.auth.getSession();
    await handleSession(data ? data.session : null);
  }

  /* ---------------- Lists feature ---------------- */
  function renderQuizSuggestions(){
    const wrap = el("quiz-suggest");
    const chipsWrap = el("quiz-suggest-chips");
    const products = profile.answeredProducts || [];
    if (!products.length){ wrap.style.display = "none"; return; }
    wrap.style.display = "block";
    chipsWrap.innerHTML = "";
    const seen = new Set();
    products.forEach(entry => {
      const key = entry.product.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      const already = draftItems.some(d => d.product.toLowerCase() === key);
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "sg-chip" + (already ? " added" : "");
      chip.textContent = (already ? "✓ " : "+ ") + entry.product;
      if (!already){
        chip.addEventListener("click", () => {
          draftItems.push({ product: entry.product, cat: entry.cat });
          renderDraftItems();
          renderQuizSuggestions();
        });
      }
      chipsWrap.appendChild(chip);
    });
  }

  function renderDraftItems(){
    const wrap = el("draft-items");
    wrap.innerHTML = "";
    draftItems.forEach((it, idx) => {
      const chip = document.createElement("span");
      chip.className = "draft-chip";
      chip.innerHTML = esc(it.product) + ' <span style="color:var(--ink-soft)">(' + CATEGORY_LABELS[it.cat] + ')</span> ';
      const rm = document.createElement("button");
      rm.type = "button"; rm.textContent = "×";
      rm.addEventListener("click", () => { draftItems.splice(idx,1); renderDraftItems(); renderQuizSuggestions(); });
      chip.appendChild(rm);
      wrap.appendChild(chip);
    });
  }

  async function loadLists(){
    if (!supabase || !uid) return [];
    try{
      const { data, error } = await supabase
        .from("shopping_lists")
        .select("id, name, items, created_at")
        .eq("user_id", uid)
        .order("created_at", { ascending:false });
      if (error || !data) return [];
      return data.map(row => ({ id: row.id, data: { name: row.name, items: row.items || [] } }));
    } catch(e){ return []; }
  }

  async function saveList(name, items){
    if (!supabase || !uid) return false;
    try{
      const { error } = await supabase.from("shopping_lists").insert({ user_id: uid, name, items });
      return !error;
    } catch(e){ return false; }
  }

  async function deleteList(id){
    if (!supabase || !uid) return false;
    try{
      const { error } = await supabase.from("shopping_lists").delete().eq("id", id).eq("user_id", uid);
      return !error;
    } catch(e){ return false; }
  }

  let openListId = null;

  function showListsOverviewChrome(show){
    ["btn-new-list"].forEach(i => { const n = el(i); if (n) n.style.display = show ? "" : "none"; });
    if (!show){ const f = el("new-list-form"); if (f) f.style.display = "none"; }
  }

  /* Detail van één lijstje: per product rechts de winkels die het in promo hebben */
  function renderListDetail(entry, container){
    const data = entry.data || entry;
    const items = data.items || [];
    const head = document.createElement("div");
    head.className = "ld-head";
    head.innerHTML =
      '<button type="button" class="ld-back">‹ Alle lijstjes</button>' +
      '<div class="ld-title">' + esc(data.name || "Naamloos lijstje") + '</div>' +
      '<div class="lmeta">' + items.length + ' product' + (items.length===1?'':'en') + ' · promo\'s voor ' + esc(dayLabel().toLowerCase()) + '</div>';
    head.querySelector(".ld-back").addEventListener("click", () => { openListId = null; refreshListsUI(); window.scrollTo(0,0); });
    container.appendChild(head);
    if (liveError){ const er = document.createElement("div"); er.className = "loc-status"; er.textContent = liveError; container.appendChild(er); }
    if (!items.length){ container.insertAdjacentHTML("beforeend", '<div class="empty-state">Dit lijstje is leeg.</div>'); return; }

    const storeTotals = {};
    const card = document.createElement("div");
    card.className = "list-card ld-card";
    items.forEach(it => {
      const hits = promosForProduct(it.product);
      const byStore = {};
      hits.forEach(p => { if (!byStore[p.store] || p.pct > byStore[p.store].pct) byStore[p.store] = p; });
      const stores = Object.values(byStore).sort((a,b) => b.pct - a.pct);
      stores.forEach(p => { storeTotals[p.store] = (storeTotals[p.store] || 0) + 1; });
      const row = document.createElement("div");
      row.className = "ld-row";
      row.innerHTML =
        '<div class="ld-prod"><div class="ld-pname">' + esc(it.product) + '</div>' +
        '<div class="ld-pcat">' + esc(CATEGORY_LABELS[it.cat] || "") + '</div></div>' +
        '<div class="ld-stores">' + (stores.length ? stores.map(p =>
          '<a class="ld-store" href="' + esc(p.url || storeUrl(p.store)) + '" target="_blank" rel="noopener" title="' + esc(p.name) + '">' +
          esc(p.store) + (p.pct ? ' <b>-' + Math.round(p.pct) + '%</b>' : '') + '</a>').join("")
          : '<span class="ld-none">geen promo</span>') + '</div>';
      if (hits.length){
        row.classList.add("ld-expandable");
        const more = document.createElement("div");
        more.className = "promo-list ld-more";
        more.style.display = "none";
        more.innerHTML = hits.slice(0,6).map(p => promoItemHtml(p, storeUrl(p.store), true)).join("");
        row.querySelector(".ld-prod").addEventListener("click", () => { more.style.display = more.style.display === "none" ? "grid" : "none"; });
        row.appendChild(more);
      }
      card.appendChild(row);
    });
    const tops = Object.entries(storeTotals).sort((a,b) => b[1]-a[1]);
    if (tops.length){
      const sum = document.createElement("div");
      sum.className = "list-best";
      sum.innerHTML = '<span>Meeste promo\'s voor dit lijstje:</span><span class="lb-store">' + esc(tops[0][0]) + ' · ' + tops[0][1] + ' van ' + items.length + ' producten</span>';
      container.appendChild(sum);
    }
    container.appendChild(card);
    const tip = document.createElement("div");
    tip.className = "ld-tip";
    tip.textContent = "Tik op een product om de promo's te zien, of op een winkel om naar de promo te gaan.";
    container.appendChild(tip);
  }

  async function refreshListsUI(){
    const status = el("lists-status");
    const container = el("lists-container");
    if (!supabase || !uid){
      status.textContent = "Lijstjes opslaan werkt niet — log opnieuw in.";
      container.innerHTML = "";
      return;
    }
    status.textContent = "";
    await loadLiveData();
    const lists = await loadLists();
    if (currentView !== "lists") return;
    container.innerHTML = "";
    const openEntry = openListId ? lists.find(e => e.id === openListId) : null;
    showListsOverviewChrome(!openEntry);
    if (openEntry){ renderListDetail(openEntry, container); return; }
    openListId = null;
    if (!lists.length){
      container.innerHTML = '<div class="empty-state">Nog geen lijstjes opgeslagen. Maak er hierboven een aan.</div>';
      return;
    }
    lists.forEach(entry => {
      const id = entry.id || (entry.data && entry.data.id);
      const data = entry.data || entry;
      const items = data.items || [];
      const cats = items.map(it => it.cat);
      const ranked = computeStoreRanking(cats.filter(c => c), items.map(it => it.product));
      const best = ranked[0];
      const maxScore = ranked[0] ? ranked[0].finalScore || 1 : 1;
      const pct = best ? Math.round((best.finalScore / maxScore) * 100) : 0;

      const card = document.createElement("div");
      card.className = "list-card";
      let tagsHtml = items.map(it => '<span class="litag">' + esc(it.product) + '</span>').join("");
      card.innerHTML =
        '<div class="lname">' + esc(data.name || "Naamloos lijstje") + '</div>' +
        '<div class="lmeta">' + items.length + ' product' + (items.length===1?'':'en') + '</div>' +
        '<div class="list-items-tags">' + (tagsHtml || '<span class="litag">leeg</span>') + '</div>' +
        (best ? ('<div class="list-best"><span>Beste winkel voor dit lijstje:</span><span class="lb-store">' + esc(best.name) + ' · ' + pct + '% match · -' + best.avgDiscount + '% gem.</span></div>') : "") +
        '<div class="list-actions">' +
          '<button type="button" class="btn-open-list">Bekijk promo\'s per product ›</button>' +
          '<button type="button" class="btn-del-list">Verwijderen</button>' +
        '</div>';
      card.classList.add("list-card-click");
      const open = () => { openListId = id; refreshListsUI(); };
      card.querySelector(".btn-open-list").addEventListener("click", (e) => { e.stopPropagation(); open(); });
      card.addEventListener("click", (e) => { if (!e.target.closest("button")) open(); });
      card.querySelector(".btn-del-list").addEventListener("click", async (e) => {
        e.stopPropagation();
        card.style.opacity = "0.5";
        const ok = await deleteList(id);
        if (ok) refreshListsUI(); else card.style.opacity = "1";
      });
      container.appendChild(card);
    });
  }

  /* ---------------- Wire up ---------------- */
  el("btn-start").addEventListener("click", startLocating);
  el("btn-skip-to-app").addEventListener("click", skipOnboardingEntirely);
  el("btn-skip-location").addEventListener("click", () => {
    coords = null;
    if (timerHandle) clearInterval(timerHandle);
    startQuiz();
  });
  el("btn-next").addEventListener("click", advance);
  el("btn-skip-quiz").addEventListener("click", finishQuizNow);
  el("btn-redo-quiz").addEventListener("click", () => { showOnboardingScreen("intro"); });

  el("bn-radar").addEventListener("click", () => showApp("radar"));
  el("bn-lists").addEventListener("click", () => { openListId = null; showApp("lists"); });
  el("bn-favs").addEventListener("click", () => showApp("favs"));
  el("bn-profile").addEventListener("click", () => showApp("profile"));

  /* Favorieten */
  el("btn-add-fav").addEventListener("click", () => { addFav(el("fav-input").value); el("fav-input").value = ""; });
  el("fav-input").addEventListener("keydown", (e) => { if (e.key === "Enter"){ addFav(el("fav-input").value); el("fav-input").value = ""; } });

  /* Profiel */
  el("btn-save-profile").addEventListener("click", async () => {
    profile.homeAddress = el("prof-home").value.trim();
    profile.workAddress = el("prof-work").value.trim();
    el("profile-status").textContent = "Opslaan…";
    const ok = await saveProfile();
    el("profile-status").textContent = ok ? "Opgeslagen." : "Opslaan lukte niet — probeer opnieuw.";
    updateLocBtnLabel();
  });
  el("btn-profile-quiz").addEventListener("click", () => { showOnboardingScreen("intro"); });
  el("btn-profile-logout").addEventListener("click", handleLogout);

  /* Day picker */
  el("day-prev").addEventListener("click", () => shiftDay(-1));
  el("day-next").addEventListener("click", () => shiftDay(1));
  el("day-label-btn").addEventListener("click", () => {
    const inp = el("day-date-input");
    try { if (inp.showPicker) { inp.showPicker(); return; } } catch(e){}
    inp.click();
  });
  el("day-date-input").addEventListener("change", (e) => {
    if (!e.target.value) return;
    setDay(new Date(e.target.value + "T12:00:00"));
  });

  /* Location modal */
  el("loc-btn").addEventListener("click", openLocModal);
  el("loc-modal-close").addEventListener("click", closeLocModal);
  el("loc-modal").addEventListener("click", (e) => { if (e.target.id === "loc-modal") closeLocModal(); });
  el("loc-modal").querySelectorAll(".modal-opt").forEach(b => {
    b.addEventListener("click", () => chooseLocMode(b.dataset.mode));
  });

  el("btn-new-list").addEventListener("click", () => {
    draftItems = [];
    renderDraftItems();
    renderQuizSuggestions();
    el("new-list-name").value = "";
    el("new-item-name").value = "";
    el("auto-cat-label").textContent = "Categorie wordt automatisch herkend.";
    el("new-list-form").style.display = "block";
  });
  el("btn-cancel-list").addEventListener("click", () => { el("new-list-form").style.display = "none"; });
  el("new-item-name").addEventListener("input", (e) => {
    const name = e.target.value.trim();
    if (!name){ el("auto-cat-label").textContent = "Categorie wordt automatisch herkend."; return; }
    const cat = detectCategory(name);
    el("auto-cat-label").innerHTML = "Categorie: <strong>" + esc(CATEGORY_LABELS[cat]) + "</strong> (automatisch)";
  });
  el("new-item-name").addEventListener("keydown", (e) => { if (e.key === "Enter") el("btn-add-item").click(); });
  el("btn-add-item").addEventListener("click", () => {
    const name = el("new-item-name").value.trim();
    if (!name) return;
    const cat = detectCategory(name);
    draftItems.push({ product: name, cat });
    el("new-item-name").value = "";
    el("auto-cat-label").textContent = "Categorie wordt automatisch herkend.";
    renderDraftItems();
    renderQuizSuggestions();
  });
  el("btn-save-list").addEventListener("click", async () => {
    const name = el("new-list-name").value.trim() || "Mijn lijstje";
    if (!draftItems.length){ el("lists-status").textContent = "Voeg minstens één product toe."; return; }
    el("lists-status").textContent = "Opslaan…";
    const ok = await saveList(name, draftItems);
    el("lists-status").textContent = ok ? "" : "Opslaan lukte niet — probeer opnieuw.";
    if (ok){
      el("new-list-form").style.display = "none";
      refreshListsUI();
    }
  });

  el("auth-tab-login").addEventListener("click", () => setAuthMode("login"));
  el("auth-tab-signup").addEventListener("click", () => setAuthMode("signup"));
  el("btn-auth-submit").addEventListener("click", handleAuthSubmit);
  el("btn-google").addEventListener("click", handleGoogleLogin);
  el("auth-password").addEventListener("keydown", (e) => { if (e.key === "Enter") handleAuthSubmit(); });
  el("btn-logout").addEventListener("click", handleLogout);

  buildProductDatalist();
  attachAutocomplete(el("fav-input"), (name) => { addFav(name); el("fav-input").value = ""; });
  attachAutocomplete(el("new-item-name"), () => { el("btn-add-item").click(); });
  updateDayButtons();
  initSupabase();
})();
