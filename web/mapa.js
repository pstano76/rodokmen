"use strict";
// Mapa miest z rodokmeňa. Podklad je OpenStreetMap po dlaždiciach, dá sa vypnúť.
// Rátanie zobrazenia vychádza z mapy v Atavii 2 (© Martin „Nethar“ Doležal, GPL-3.0).

const DLAZDICA = 256, PRIBLIZENIE = { od: 2, po: 17 };
/** Zemepisná poloha na body sveta v priblížení `z` a späť. */
function naBody(lat, lon, z) {
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180), svet = DLAZDICA * 2 ** z;
  return [((lon + 180) / 360) * svet, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * svet];
}
function naPolohu(x, y, z) {
  const svet = DLAZDICA * 2 ** z, n = Math.PI - (2 * Math.PI * y) / svet;
  return [(180 / Math.PI) * Math.atan(Math.sinh(n)), (x / svet) * 360 - 180];
}
/** Stred a priblíženie, pri ktorom je vidieť všetky miesta. */
function pohladNa(miesta, w, h) {
  if (!miesta.length) return { lat: 48.9, lon: 19.5, z: 7 };
  const b = miesta.map((m) => naBody(m.lat, m.lon, 0));
  const [xs, ys] = [b.map((q) => q[0]), b.map((q) => q[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const z = Math.min(12, Math.log2(Math.max(60, w - 150) / Math.max(x1 - x0, 1e-6)), Math.log2(Math.max(60, h - 110) / Math.max(y1 - y0, 1e-6)));
  const zz = Math.max(PRIBLIZENIE.od, z);
  // vpravo viac miesta, sú tam názvy a tlačidlá
  const [lat, lon] = naPolohu((x0 + x1) / 2 + 35 / 2 ** zz, (y0 + y1) / 2, 0);
  return { lat, lon, z: zz };
}
/** Miesta, ktoré by sa na obrazovke prekrývali, spojí do jednej značky. */
function zoskup(miesta, z, odstup = 34) {
  const von = [];
  for (const m of [...miesta].sort((a, b) => b.events.length - a.events.length)) {
    const [x, y] = naBody(m.lat, m.lon, z);
    const k = von.find((q) => Math.hypot(q.x - x, q.y - y) < odstup);
    if (k) k.miesta.push(m);
    else von.push({ x, y, miesta: [m] });
  }
  return von;
}

const mapaVolby = { pohlad: null, vybrane: null };
const zMiesta = (m) => new Set(m.events.map((u) => u.person)).size;

async function obsahMapy(telo) {
  const okolo = osoby.some((o) => o.id === osVolby.okolo) ? osVolby.okolo : null;
  const data = await invoke("mapa_miest", { okolo });
  const volba = okolo !== null && prepinac("Koho ukázať", { blizki: osoby.find((o) => o.id === okolo).meno, vsetci: "Všetkých" }, "blizki", () => { osVolby.okolo = null; mapaVolby.pohlad = null; ukazPrehlad(); });
  const chyba = data.missing.length;
  const podklad = p("input", { type: "checkbox", checked: nastavenia.podklad });
  const mapa = p("div", { class: "mapa", role: "application", "aria-label": "Mapa miest" });
  const riadok = p("div", { class: "os-mierka" },
    p("span", { class: "tlmeny" }, tvar(data.places.length, "miesto", "miesta", "miest"),
      chyba > 0 && [", ", p("button", { type: "button", class: "text-odkaz", klik: () => doplnPolohy() }, `bez polohy ${chyba}`)]),
    p("label", { class: "zaskrtnutie" }, podklad, p("span", {}, "Podklad z internetu")));
  telo.addEventListener("hotovo", () => {
    const m = zivaMapa(mapa, data.places, podklad.checked);
    podklad.addEventListener("change", () => { zmenNastavenie({ podklad: podklad.checked }); m.podklad(podklad.checked); });
  }, { once: true });
  return [p("div", { class: "obsah os-ovladanie" }, volba, riadok), mapa];
}

function zivaMapa(plocha, miesta, sPodkladom) {
  const w = () => plocha.clientWidth;
  const hladane = miesta.find((m) => m.name === mapaVolby.vybrane);
  const vrstvy = p("div", { class: "mapa-vrstvy" });
  const znacky = p("div", { class: "mapa-znacky" });
  const list = p("section", { class: "mapa-list", hidden: true, "aria-live": "polite" });
  // zoznam osôb zakryje spodok, stred mapy je v strede toho, čo ostalo vidieť
  const h = () => plocha.clientHeight - (list.hidden ? 0 : list.offsetHeight);
  const v = mapaVolby.pohlad ??= hladane ? { lat: hladane.lat, lon: hladane.lon, z: 11 } : pohladNa(miesta, w(), h());
  const zdroj = p("button", { type: "button", class: "mapa-zdroj", klik: () => invoke("zdroj_mapy").catch(ohlas) }, p("span", {}, "© prispievatelia OpenStreetMap"));
  const tl = (znak, meno, klik) => p("button", { type: "button", class: "ikona", "aria-label": meno, klik }, ikona(znak));
  const zmenPriblizenie = (o) => { v.z = Math.max(PRIBLIZENIE.od, Math.min(PRIBLIZENIE.po, Math.round(v.z) + o)); kresli(); };
  plocha.replaceChildren(vrstvy, znacky, p("div", { class: "mapa-tlacidla" },
    tl("pridaj", "Priblížiť", () => zmenPriblizenie(1)), tl("uber", "Oddialiť", () => zmenPriblizenie(-1)),
    tl("vsetko", "Ukázať všetky miesta", () => { ukazMiesto(null); Object.assign(v, pohladNa(miesta, w(), h())); kresli(); })), zdroj, list);

  const urovne = new Map(); // celé priblíženie → vrstva s dlaždicami
  let podklad = sPodkladom, zoskupene = null, ram = 0, pokoj = 0;
  const kresli = () => { ram ||= requestAnimationFrame(() => { ram = 0; if (plocha.isConnected) prekresli(); }); };

  function prekresli() {
    const cela = Math.max(PRIBLIZENIE.od, Math.min(PRIBLIZENIE.po, Math.round(v.z)));
    zdroj.hidden = !podklad;
    plocha.classList.toggle("bez-podkladu", !podklad);
    if (podklad) dlazdice(cela);
    for (const [z, u] of urovne) {
      const m = 2 ** (v.z - z), [cx, cy] = naBody(v.lat, v.lon, z);
      u.vrstva.style.transform = `translate(${w() / 2 + (u.x0 - cx) * m}px, ${h() / 2 + (u.y0 - cy) * m}px) scale(${m})`;
    }
    // Kým sa približuje, značky držia svoje miesto a zoskupia sa nanovo až po skončení.
    if (zoskupene === null || Math.abs(zoskupene - v.z) > 1) nakresliZnacky();
    else if (zoskupene !== v.z) {
      clearTimeout(pokoj);
      pokoj = setTimeout(() => { if (prsty.size > 1) return; nakresliZnacky(); umiestniZnacky(); }, 180);
    }
    umiestniZnacky();
  }
  /** Každá značka vždy presne na svojom mieste, rátané pre práve platné priblíženie. */
  function umiestniZnacky() {
    const [sx, sy] = naBody(v.lat, v.lon, v.z), [dx, dy] = [w() / 2 - sx, h() / 2 - sy];
    for (const e of znacky.children) {
      const [x, y] = naBody(e.miesta[0].lat, e.miesta[0].lon, v.z);
      e.style.transform = `translate(${x + dx}px, ${y + dy}px)`;
    }
  }

  function dlazdice(z) {
    const m = 2 ** (v.z - z), pocet = 2 ** z, [cx, cy] = naBody(v.lat, v.lon, z);
    if (!urovne.has(z)) {
      // počiatok vrstvy pri strede obrazovky, nech sa neráta s miliónmi bodov
      const u = { x0: Math.floor(cx / DLAZDICA) * DLAZDICA, y0: Math.floor(cy / DLAZDICA) * DLAZDICA, vrstva: p("div", {}), obrazky: new Map() };
      vrstvy.append(u.vrstva);
      urovne.set(z, u);
      // predošlé priblíženie ostane pod novým, kým sa nové nenačíta
      setTimeout(() => { for (const [i, q] of urovne) if (i !== Math.round(v.z) && i !== z) { q.vrstva.remove(); urovne.delete(i); } }, 1200);
    }
    const u = urovne.get(z), [pw, ph] = [w() / 2 / m, h() / 2 / m], dole = (plocha.clientHeight - h() / 2) / m;
    const potrebne = new Set();
    for (let y = Math.max(0, Math.floor((cy - ph) / DLAZDICA)); y <= Math.min(pocet - 1, Math.floor((cy + dole) / DLAZDICA)); y++) {
      for (let x = Math.floor((cx - pw) / DLAZDICA); x <= Math.floor((cx + pw) / DLAZDICA); x++) {
        const kluc = `${x}/${y}`;
        potrebne.add(kluc);
        if (u.obrazky.has(kluc)) continue;
        const i = p("img", { alt: "", draggable: "false", style: `left:${x * DLAZDICA - u.x0}px;top:${y * DLAZDICA - u.y0}px`,
          src: dlazdicaUrl(z, ((x % pocet) + pocet) % pocet, y) });
        i.addEventListener("error", () => { i.style.visibility = "hidden"; });
        u.obrazky.set(kluc, i);
        u.vrstva.append(i);
      }
    }
    // čo je mimo obrazovky, netreba držať; zo zariadenia sa načíta znova hneď
    if (u.obrazky.size > 80) for (const [kluc, i] of u.obrazky) if (!potrebne.has(kluc)) { i.remove(); u.obrazky.delete(kluc); }
  }

  function nakresliZnacky() {
    zoskupene = v.z;
    clearTimeout(pokoj);
    const [sx, sy] = naBody(v.lat, v.lon, v.z);
    const obsadene = [];
    znacky.replaceChildren(...zoskup(miesta, v.z).map((q) => {
      const [x, y] = [q.x - sx, q.y - sy], prve = q.miesta[0];
      const viac = q.miesta.length > 1;
      const e = p("button", {
        type: "button", class: `znacka ${viac ? "viac" : ""}`, "aria-pressed": String(q.miesta.some((m) => m.name === mapaVolby.vybrane)),
        "aria-label": viac ? `${prve.name} a ďalšie: ${q.miesta.length}` : prve.name,
      }, p("i", {}, viac && q.miesta.length));
      e.miesta = q.miesta;
      e.addEventListener("click", (u) => { if (u.detail === 0) tuk(e); }); // klávesnica a čítačka
      // názov len tam, kde neprekryje iný; pri skupine názov najpoužívanejšieho miesta
      const r = { x0: x + 14, x1: x + 26 + prve.name.length * 8.5, y0: y - 11, y1: y + 11 };
      if (!obsadene.some((o) => r.x0 < o.x1 && r.x1 > o.x0 && r.y0 < o.y1 && r.y1 > o.y0)) e.append(p("b", {}, prve.name));
      obsadene.push(r, { x0: x - 15, x1: x + 15, y0: y - 15, y1: y + 15 });
      return e;
    }));
  }

  function tuk(e) {
    if (e.miesta.length === 1) return ukazMiesto(e.miesta[0]);
    // skupina: priblížiť tak, aby sa rozdelila; rovnaké miesta s jednou polohou ukázať zoznamom
    const novy = pohladNa(e.miesta, w(), h());
    const rozdeli = zoskup(e.miesta, Math.min(PRIBLIZENIE.po, novy.z)).length > 1 && v.z < PRIBLIZENIE.po - 0.5;
    if (!rozdeli) return vyberMoznost("Miesta", e.miesta.map((m) => ({ text: m.name, popis: tvar(zMiesta(m), "osoba", "osoby", "osôb") }))).then((i) => { if (i !== null) ukazMiesto(e.miesta[i]); });
    Object.assign(v, { ...novy, z: Math.max(v.z + 1, Math.min(PRIBLIZENIE.po, novy.z)) });
    kresli();
  }

  function ukazMiesto(m) {
    const pred = h();
    mapaVolby.vybrane = m?.name ?? null;
    for (const e of znacky.children) e.setAttribute("aria-pressed", String(!!m && e.miesta.includes(m)));
    list.hidden = !m;
    if (m) naplnZoznam(m);
    // mapa sa pri otvorení zoznamu nepohne, iba ak by miesto ostalo pod ním
    const [cx, cy] = naBody(v.lat, v.lon, v.z);
    [v.lat, v.lon] = naPolohu(cx, cy + (h() - pred) / 2, v.z);
    if (m) {
      const [, y] = naBody(m.lat, m.lon, v.z), [, nove] = naBody(v.lat, v.lon, v.z);
      if (Math.abs(y - nove) > h() / 2 - 30) Object.assign(v, { lat: m.lat, lon: m.lon });
    }
    kresli();
  }
  function naplnZoznam(m) {
    const udalosti = [...m.events].sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));
    list.replaceChildren(
      p("div", { class: "hlava-okna" }, p("h2", {}, m.name),
        tl("navigacia", "Otvoriť v navigácii", () => naviguj(m.name)), tl("zavri", "Zavrieť miesto", () => ukazMiesto(null))),
      p("p", { class: "tlmeny" }, `${tvar(zMiesta(m), "osoba", "osoby", "osôb")}, ${tvar(udalosti.length, "udalosť", "udalosti", "udalostí")}${m.inherited ? ", poloha obce" : ""}`),
      p("div", { class: "mapa-udalosti" }, udalosti.map((u) => p("p", {}, p("span", {}, u.year ?? "?"),
        p("span", {}, menoVPrehlade({ id: u.person, name: u.name }), p("small", {}, POPISY.events[u.kind] ?? u.kind))))));
  }

  // posúvanie, dva prsty, koliesko
  const prsty = new Map();
  let zaciatok = null;
  const stred = () => { const q = [...prsty.values()]; return { x: q.reduce((s, b) => s + b.x, 0) / q.length, y: q.reduce((s, b) => s + b.y, 0) / q.length, r: q.length > 1 ? Math.hypot(q[0].x - q[1].x, q[0].y - q[1].y) : 0 }; };
  const okolo = (x, y, z) => { // zmena priblíženia tak, aby bod pod prstom ostal na mieste
    const r = plocha.getBoundingClientRect(), [dx, dy] = [x - r.left - w() / 2, y - r.top - h() / 2];
    const [cx, cy] = naBody(v.lat, v.lon, v.z), [lat, lon] = naPolohu(cx + dx, cy + dy, v.z);
    v.z = Math.max(PRIBLIZENIE.od, Math.min(PRIBLIZENIE.po, z));
    const [nx, ny] = naBody(lat, lon, v.z);
    [v.lat, v.lon] = naPolohu(nx - dx, ny - dy, v.z);
  };
  const naMape = (e) => !e.target.closest(".mapa-list, .mapa-tlacidla, .mapa-zdroj");
  plocha.addEventListener("pointerdown", (e) => {
    if (!naMape(e)) return;
    plocha.setPointerCapture(e.pointerId);
    prsty.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (prsty.size === 1) zaciatok = { x: e.clientX, y: e.clientY, cas: Date.now(), pohyb: false };
    else if (zaciatok) zaciatok.pohyb = true;
  });
  plocha.addEventListener("pointermove", (e) => {
    if (!prsty.has(e.pointerId)) return;
    const pred = stred();
    prsty.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const po = stred();
    if (zaciatok && Math.hypot(e.clientX - zaciatok.x, e.clientY - zaciatok.y) > 8) zaciatok.pohyb = true;
    if (!zaciatok?.pohyb) return;
    const [cx, cy] = naBody(v.lat, v.lon, v.z);
    [v.lat, v.lon] = naPolohu(cx + pred.x - po.x, cy + pred.y - po.y, v.z);
    if (pred.r && po.r) okolo(po.x, po.y, v.z + Math.log2(po.r / pred.r));
    kresli();
  });
  const pusti = (e) => {
    if (!prsty.delete(e.pointerId)) return;
    kresli();
    if (prsty.size) return;
    if (e.type === "pointerup" && zaciatok && !zaciatok.pohyb) {
      const z = document.elementsFromPoint(e.clientX, e.clientY).find((q) => q.closest?.(".znacka"))?.closest(".znacka");
      if (z) tuk(z);
      else ukazMiesto(null);
    }
    zaciatok = null;
  };
  plocha.addEventListener("pointerup", pusti);
  plocha.addEventListener("pointercancel", pusti);
  plocha.addEventListener("wheel", (e) => { if (!naMape(e)) return; e.preventDefault(); okolo(e.clientX, e.clientY, v.z - e.deltaY / 300); kresli(); }, { passive: false });
  new ResizeObserver(kresli).observe(plocha);

  prekresli();
  if (hladane) {
    const stred = { ...v };
    ukazMiesto(hladane);
    Object.assign(v, stred); // pohľad sa vracia presne tam, kde bol
    prekresli();
  }
  return { podklad: (ano) => { podklad = ano; if (!ano) { for (const u of urovne.values()) u.vrstva.remove(); urovne.clear(); } kresli(); } };
}
const dlazdicaUrl = (z, x, y) => window.__TAURI__.core.convertFileSrc(`${z}/${x}/${y}`, "mapa");

async function naviguj(miesto) {
  await invoke("naviguj", { miesto }).catch(ohlas);
}
/** Ťuknutie na miesto na karte osoby. */
async function ponukaMiesta(miesto) {
  const v = await vyberMoznost(miesto, [{ ikona: "navigacia", text: "Otvoriť v navigácii" }, { ikona: "mapa", text: "Ukázať na mape rodokmeňa" }]);
  if (v === 0) await naviguj(miesto);
  if (v !== 1) return;
  const { places } = await invoke("mapa_miest", { okolo: null }).catch(() => ({ places: [] }));
  if (places.some((m) => m.name === miesto)) {
    Object.assign(mapaVolby, { vybrane: miesto, pohlad: null });
    return otvorPrehlad("mapa");
  }
  if (await okno({ nadpis: "Miesto nemá polohu", text: `${miesto} sa na mape ukáže, až keď mu ju doplníš.`, ano: "Doplniť", nie: "Teraz nie" })) await doplnPolohy();
}

// ── polohy miest ───────────────────────────────────────────────────────────
/** „49.4350, 18.7889“ aj „49.4350N, 18.7889E“. */
function citajPolohu(text) {
  const m = /^\s*(-?\d{1,2}(?:[.,]\d+)?)\s*°?\s*([NS])?[\s,;]+(-?\d{1,3}(?:[.,]\d+)?)\s*°?\s*([EWV])?\s*$/i.exec(text);
  if (!m) return null;
  const lat = +m[1].replace(",", ".") * (/s/i.test(m[2] ?? "") ? -1 : 1), lon = +m[3].replace(",", ".") * (/w/i.test(m[4] ?? "") ? -1 : 1);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

/** Návrhy polôh zo zoznamu obcí ČR a SR v aplikácii. Jednoznačné sú zaškrtnuté. */
async function doplnPolohy() {
  let n;
  try {
    praca("Hľadám obce…");
    n = await invoke("navrhy_poloh");
    praca();
  } catch (e) {
    praca();
    return void ohlas(e);
  }
  const vybrane = new Map(n.navrhy.filter((x) => !x.ambiguous).map((x) => [x.place, x.hit]));
  const kde = (b) => [b.district, b.district ? "" : b.region, b.country === "SK" ? "SR" : "ČR"].filter(Boolean).join(", ");
  const uloz = p("button", { class: "tlacidlo hlavne" }, "Doplniť");
  const obnov = () => { uloz.disabled = !vybrane.size; uloz.textContent = vybrane.size ? `Doplniť (${vybrane.size})` : "Doplniť"; };
  const riadok = (x) => {
    const z = p("input", { type: "checkbox", checked: vybrane.has(x.place), "aria-label": x.place_name });
    let obec = x.hit;
    const nastav = () => { if (z.checked) vybrane.set(x.place, obec); else vybrane.delete(x.place); obnov(); };
    z.addEventListener("change", nastav);
    const vyber = x.ambiguous && p("select", { "aria-label": `Obec pre ${x.place_name}` }, x.options.map((b, i) => p("option", { value: i }, `${b.name}, ${kde(b)}`)));
    if (vyber) vyber.addEventListener("change", () => { obec = x.options[+vyber.value]; z.checked = true; nastav(); });
    return p("div", { class: "navrh" }, p("label", { class: "zaskrtnutie" }, z, p("span", {}, x.place_name, !vyber && p("small", {}, `${obec.name === x.place_name ? "" : `${obec.name}, `}${kde(obec)}`))), vyber);
  };
  const rucne = ([id, nazov]) => p("div", { class: "navrh rucne" }, p("span", {}, nazov),
    p("button", { type: "button", class: "ikona", "aria-label": `Zadať polohu: ${nazov}`, klik: () => { d.close(); zadajPolohu(id, nazov); } }, ikona("uprav")));
  const iste = n.navrhy.filter((x) => !x.ambiguous), neiste = n.navrhy.filter((x) => x.ambiguous);
  const d = $("okno");
  const form = p("form", { method: "dialog" },
    p("div", { class: "hlava-okna" }, p("h2", {}, "Doplniť polohy"), p("button", { type: "button", class: "ikona", "aria-label": "Zrušiť", klik: () => d.close() }, ikona("zavri"))),
    p("div", { class: "navrhy" },
      !n.navrhy.length && !n.nenajdene.length && p("p", {}, "Všetky miesta už polohu majú."),
      iste.length > 0 && [p("h3", {}, "Nájdené obce"), iste.map(riadok)],
      neiste.length > 0 && [p("h3", {}, "Viac obcí s týmto názvom"), neiste.map(riadok)],
      n.nenajdene.length > 0 && [p("h3", {}, "V zozname obcí nie sú"), n.nenajdene.map(rucne)]),
    n.navrhy.length > 0 && p("div", { class: "volby" }, uloz));
  form.addEventListener("submit", () => ulozPolohy(n.navrhy.filter((x) => vybrane.has(x.place)).map((x) => {
    const b = vybrane.get(x.place);
    // dom dostane polohu obce a zaradí sa pod ňu, rovnako ako v Atavii
    return { place: x.place, lat: b.lat, lon: b.lon, kind: x.house ? "address" : b.kind, municipality: x.house ? { name: b.name, lat: b.lat, lon: b.lon, kind: b.kind } : null };
  })));
  d.replaceChildren(form);
  obnov();
  d.showModal();
}

async function zadajPolohu(id, nazov) {
  let text = "", chyba;
  for (;;) {
    text = await okno({ nadpis: nazov, text: "Zadaj súradnice, napríklad z Mapy.com: 49.4350, 18.7889", pole: "Súradnice", hodnota: text, chyba, ano: "Uložiť", nie: "Zrušiť" });
    if (text === null) return;
    const q = citajPolohu(text);
    if (q) return ulozPolohy([{ place: id, ...q, kind: "", municipality: null }]);
    chyba = "Takto súradnice neprečítam. Skús dve čísla oddelené čiarkou.";
  }
}

async function ulozPolohy(polohy) {
  try {
    const z = await invoke("dopln_polohy", { polohy });
    prevezmi(z);
    ozvena(polohy.length === 1 ? "Poloha je doplnená" : `Doplnené polohy: ${polohy.length}`, true);
    mapaVolby.pohlad = null;
    if (!$("prehlad").hidden) await ukazPrehlad();
  } catch (e) {
    await ohlas(e);
  }
}

if (typeof module !== "undefined") module.exports = { naBody, naPolohu, pohladNa, zoskup, citajPolohu };
