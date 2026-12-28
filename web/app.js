"use strict";
const { invoke, convertFileSrc } = window.__TAURI__.core;
const $ = (id) => document.getElementById(id);

let strom = null; // otvorený rodokmeň
let osoby = []; // zoznam osôb zoradený podľa priezviska
let ukazane = []; // osoby po hľadaní
let vykreslene = 0;
let otvorena = null; // číslo osoby na karte
let kartaOsoby = null; // údaje osoby na karte
let uvodnaOsoba = null; // na nej sa rodokmeň otvára
let historia = {}; // popis kroku Späť a Znova
let ziadost = 0; // poradie žiadostí o kartu, starú odpoveď zahodiť

// ── drobnosti ──────────────────────────────────────────────────────────────
/** Prvok stránky. Text ide vždy cez textContent, takže údaje sa nikdy nečítajú ako HTML. */
function p(znacka, vlastnosti = {}, ...deti) {
  const e = document.createElement(znacka);
  for (const [k, v] of Object.entries(vlastnosti)) {
    if (k === "klik") e.addEventListener("click", v);
    else if (v === true) e.setAttribute(k, "");
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  e.append(...deti.flat(Infinity).filter((d) => d != null && d !== false && d !== ""));
  return e;
}
const tvar = (n, jeden, dva, vela) => `${n} ${n === 1 ? jeden : n > 1 && n < 5 ? dva : vela}`;
const pocetOsob = (n) => tvar(n, "osoba", "osoby", "osôb");
const bezDiakritiky = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const abeceda = new Intl.Collator("sk", { numeric: true });
const obrazok = (id) => convertFileSrc(`${strom.id}/${id}`, "media");
const kedy = (d) => d.toLocaleString("sk", { day: "numeric", month: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const roky = (o) => [o.birth && `* ${o.birth}`, o.death && `† ${o.death}`].filter(Boolean).join("  ");

function praca(text) {
  $("praca-text").textContent = text ?? "";
  $("praca").hidden = !text;
}

/** Okno s otázkou. Vráti text z poľa, `true`, alebo `null` pri zrušení. */
function okno({ nadpis, text, pole, hodnota, chyba, ano = "Rozumiem", nie }) {
  return new Promise((hotovo) => {
    const d = $("okno");
    const vstup = pole && p("input", { type: hodnota === undefined ? "password" : "text", value: hodnota, "aria-label": pole, placeholder: pole, autocomplete: "off" });
    let vysledok = null;
    const form = p("form", { method: "dialog" },
      p("h2", {}, nadpis), text && p("p", {}, text), vstup,
      chyba && p("p", { class: "chyba", role: "alert" }, chyba),
      p("div", { class: "volby" },
        nie && p("button", { type: "button", class: "tlacidlo", klik: () => d.close() }, nie),
        p("button", { class: "tlacidlo hlavne" }, ano)));
    form.addEventListener("submit", () => { vysledok = vstup ? vstup.value : true; });
    d.replaceChildren(form);
    d.addEventListener("close", () => hotovo(vysledok), { once: true });
    d.showModal();
    (vstup ?? form.querySelector(".hlavne")).focus();
  });
}
/** Výber z možností, prípadne s vetou pod nadpisom. Vráti poradie, alebo `null` pri zrušení. */
function vyberMoznost(nadpis, moznosti, uvod) {
  return new Promise((hotovo) => {
    const d = $("okno");
    let vybrane = null;
    d.replaceChildren(p("div", { class: "hlava-okna" }, p("h2", {}, nadpis),
      p("button", { class: "ikona", "aria-label": "Zrušiť", klik: () => d.close() }, ikona("zavri"))), uvod ? p("p", {}, uvod) : "", p("div", { class: `moznosti ${moznosti.length > 6 || moznosti.some((m) => m.trieda === "pol") ? "husto" : ""}` },
      moznosti.map((m, i) => {
        const { text, popis, vypnute, ikona: znak, trieda = "" } = typeof m === "string" ? { text: m } : m;
        return p("button", { class: `tlacidlo ${trieda}`, disabled: !!vypnute, klik: () => { vybrane = i; d.close(); } },
          znak && ikona(znak), p("span", {}, text, popis && p("small", {}, popis)));
      })));
    d.addEventListener("close", () => hotovo(vybrane), { once: true });
    d.showModal();
  });
}

let ozvenaCas = 0;
/** Krátka správa dole. Po zmene ponúka krok späť. */
function ozvena(text, spat = true) {
  if (!text) return;
  $("ozvena").replaceChildren(p("span", {}, text), ...(spat ? [p("button", { klik: () => krok(true) }, "Späť")] : []));
  $("ozvena").hidden = false;
  clearTimeout(ozvenaCas);
  ozvenaCas = setTimeout(() => { $("ozvena").hidden = true; }, 8000);
}

const ohlas = (e) => okno({
  nadpis: "Nepodarilo sa",
  text: e?.druh === "HesloZle" || e?.druh === "HesloTreba" ? "Heslo k tomuto súboru alebo zálohe nesedí." : e?.text ?? String(e),
});

/** Zavolá príkaz a pri zaheslovanom rodokmeni si pýta heslo, kým nesedí alebo sa nezruší. */
async function sHeslom(prikaz, udaje, text, nadpis = "Rodokmeň má heslo") {
  let heslo = null, chyba = null;
  for (;;) {
    praca(text);
    try {
      return await invoke(prikaz, { ...udaje, heslo });
    } catch (e) {
      if (e?.druh !== "HesloTreba" && e?.druh !== "HesloZle") throw e;
      chyba = e.druh === "HesloZle" ? "Heslo nesedí. Skús to znova." : null;
    } finally {
      praca();
    }
    heslo = await okno({ nadpis, pole: "Heslo", chyba, ano: "Otvoriť", nie: "Zrušiť" });
    if (heslo === null) return null;
  }
}

// ── úvodná obrazovka ───────────────────────────────────────────────────────
async function uvod() {
  const stromy = await invoke("stromy");
  $("ozvena").hidden = true;
  strom = null;
  otvorena = null;
  $("rodokmen").hidden = true;
  $("uvod").hidden = false;
  $("uvod").replaceChildren(
    p("div", { class: "platno-uvod" },
      p("button", { class: "ikona", "aria-label": "Nastavenia", klik: otvorNastavenia }, ikona("nastavenia")), p("h1", {}, "Rodokmeň"), p("div", { class: "vysivka" })),
    stromy.length
      ? p("div", { class: "stromy" }, stromy.map((s) =>
          p("div", { class: "strom" },
            p("button", { class: "otvor", klik: () => otvor(s) },
              p("strong", {}, s.nazov),
              p("span", {}, [s.osob ? pocetOsob(s.osob) : "", s.pridany && `pridaný ${kedy(new Date(s.pridany * 1000))}`, s.heslo && "s heslom"].filter(Boolean).join(", ")),
              s.neulozene && p("span", { class: "pozor" }, "Zmeny sú zatiaľ len v tomto zariadení")),
            p("button", { class: "ikona", "aria-label": `Odstrániť ${s.nazov}`, klik: () => odstran(s) }, ikona("kos")))))
      : p("p", {}, "Vyber súbor z Atavie (.atavia) alebo zo starého programu Ancestry (.rodz, .rodx, .rod)."),
    p("button", { class: `tlacidlo ${stromy.length ? "" : "hlavne"}`, id: "vyber", klik: vyber }, ikona("otvor"), "Otvoriť súbor"),
    p("p", { class: "tlmeny" }, "Aplikácia si urobí vlastnú kópiu. Pôvodný súbor sa nezmení."));
}

async function licencie() {
  try {
    const text = await (await fetch("licencie.txt")).text();
    const d = $("okno");
    d.replaceChildren(p("h2", {}, "Licencie"), p("pre", { class: "licencie", tabindex: "0" }, text),
      p("div", { class: "volby" }, p("button", { class: "tlacidlo hlavne", klik: () => d.close() }, "Zavrieť")));
    d.showModal();
  } catch (e) {
    await ohlas(e);
  }
}

async function vyber() {
  try {
    praca("Čítam súbor…");
    const vybraty = await invoke("vyber_subor");
    praca();
    if (!vybraty) return;
    const o = await sHeslom("preved", {}, "Prevádzam rodokmeň…");
    if (!o) return void invoke("zahod_odlozeny");
    ukazRodokmen(o);
    const starsi = (await invoke("stromy")).filter((s) => s.id !== o.strom.id && s.nazov === o.strom.nazov).at(-1);
    if (starsi) await ponukniNahradenie(starsi, o.strom, true);
    if (o.upozornenia.length) await okno({ nadpis: "Prevod má upozornenia", text: o.upozornenia.join("\n") });
  } catch (e) {
    praca();
    await ohlas(e);
  }
}

/** Otázka, či práve otvorený novší rodokmeň nahradí starší. `true` = nahradil. */
async function ponukniNahradenie(starsi, novy, mozuOstatOba) {
  let heslo = null;
  let r;
  for (let chyba = null; ;) {
    try {
      r = await invoke("porovnaj", { stary: starsi.id, heslo });
      break;
    } catch (e) {
      if (e?.druh !== "HesloTreba" && e?.druh !== "HesloZle") throw e;
      heslo = await okno({ nadpis: "Heslo staršieho rodokmeňa", pole: "Heslo", chyba, ano: "Porovnať", nie: "Zrušiť" });
      if (heslo === null) return false;
      chyba = "Heslo nesedí. Skús to znova.";
    }
  }
  const mena = r.chybaju.slice(0, 8).join(", ") + (r.chybaju.length > 8 ? " a ďalší" : "");
  const ano = await okno({
    nadpis: mozuOstatOba ? `Nahradiť starší ${starsi.nazov}?` : "Nahradiť týmto súborom?",
    text: [
      `V novom súbore: ${pocetOsob(novy.osob)}. V staršom: ${pocetOsob(starsi.osob)}.`,
      `Pribudlo: ${r.pribudli}. Iné meno alebo dátum: ${r.zmenene}. Chýba: ${r.chybaju.length}.`,
      r.chybaju.length && `V novom súbore nie sú: ${mena}.`,
      starsi.neulozene && "Pozor: v staršom sú zmeny, ktoré si neuložil do súboru. V novom nemusia byť.",
      "Starší stav ostane medzi zálohami.",
    ].filter(Boolean).join("\n\n"),
    ano: "Nahradiť", nie: mozuOstatOba ? "Nechať oba" : "Zrušiť",
  });
  if (!ano) return false;
  praca("Nahrádzam…");
  try {
    const o = await invoke("nahrad", { stary: starsi.id, heslo });
    prevezmi(o);
    otvorena = null;
    if (history.state?.stav === "osoba") history.back();
    else if (history.state?.stav === "panel") history.go(-2);
    ozvena("Rodokmeň je nahradený novším", false);
    return true;
  } finally {
    praca();
  }
}

/** Z ponuky otvoreného rodokmeňa: vybrať novší súbor a nahradiť ho. */
async function nahradSuborom() {
  const starsi = strom;
  let novy = null;
  try {
    praca("Čítam súbor…");
    const vybraty = await invoke("vyber_subor");
    praca();
    if (!vybraty) return;
    const o = await sHeslom("preved", {}, "Prevádzam rodokmeň…", "Nový súbor má heslo");
    if (!o) return void invoke("zahod_odlozeny");
    novy = o.strom;
    if (await ponukniNahradenie(starsi, novy, false)) return;
  } catch (e) {
    praca();
    await ohlas(e);
  }
  if (!novy) return;
  // rozmyslel si to alebo to zlyhalo: nový preč, späť k pôvodnému
  try {
    praca("Vraciam pôvodný rodokmeň…");
    if ((await invoke("stromy")).some((s) => s.id === novy.id)) await invoke("odstran", { id: novy.id });
    const o = await sHeslom("otvor", { id: starsi.id }, "Otváram…");
    if (!o) return void history.go(-(history.state?.hlbka ?? 1));
    prevezmi(o);
    obnovKartu();
  } catch (e) {
    praca();
    await ohlas(e);
  }
}

async function otvor(s) {
  try {
    const o = await sHeslom("otvor", { id: s.id }, "Otváram…");
    if (o) ukazRodokmen(o);
  } catch (e) {
    await ohlas(e);
  }
}

async function odstran(s) {
  const ano = await okno({
    nadpis: `Odstrániť ${s.nazov}?`,
    text: s.neulozene
      ? "Pozor: sú v ňom zmeny, ktoré nemáš uložené v súbore. Odstránením o ne navždy prídeš. Najprv rodokmeň otvor a v ponuke ⋮ zvoľ Uložiť súbor."
      : "Odstráni sa kópia v tejto aplikácii aj s jej zálohami. Súbory mimo aplikácie ostanú.",
    ano: "Odstrániť", nie: "Ponechať",
  });
  if (!ano) return;
  try {
    await invoke("odstran", { id: s.id });
  } catch (e) {
    await ohlas(e);
  }
  await uvod();
}

// ── zoznam osôb ────────────────────────────────────────────────────────────
/** Prevezme zoznam osôb z odpovede na otvorenie alebo na zmenu. */
function prevezmi(o) {
  strom = o.strom;
  historia = o.historia ?? {};
  $("nazov").textContent = strom.nazov;
  if ("uvodna" in o) uvodnaOsoba = o.uvodna;
  podklad = null;
  osoby = o.osoby.map((x) => ({
    ...x,
    meno: [x.surname, x.given].filter(Boolean).join(" ") || "Bez mena",
    kluc: bezDiakritiky([x.given, x.surname, x.birth_surname, x.birth, x.death].filter(Boolean).join(" ")),
  })).sort((a, b) =>
    // osoby bez priezviska na koniec, rovnaké mená podľa narodenia
    !a.surname - !b.surname || abeceda.compare(a.surname, b.surname) || abeceda.compare(a.given, b.given)
    || (a.birth_sort ?? Infinity) - (b.birth_sort ?? Infinity) || a.id - b.id);
  hladaj(true);
}

function ukazRodokmen(o) {
  formular = null;
  $("hladaj").value = "";
  filter = { ...BEZ_FILTRA };
  zmenNastavenie({ posledny: o.strom.id });
  prevezmi(o);
  $("osoby").scrollTop = 0;
  $("uvod").hidden = true;
  $("rodokmen").hidden = false;
  $("rodokmen").classList.remove("s-kartou", "s-formularom", "s-panelom");
  $("karta").replaceChildren(p("p", { class: "vyzva" }, "Vyber osobu zo zoznamu"));
  otvorena = null;
  oznac();
  vojdi({ stav: "zoznam" });
  // úvodná osoba sa otvorí všade, naposledy vybraná len na tablete vedľa zoznamu
  if (o.uvodna || (o.vybrana && matchMedia("(min-width: 840px)").matches)) prejdi(o.uvodna ?? o.vybrana);
}

let hladanie = 0;
/** `ostan`: po zmene údajov nechá zoznam tam, kde bol. */
async function hladaj(ostan) {
  const moje = ++hladanie;
  const poloha = ostan === true ? $("osoby").scrollTop : 0;
  const bolo = ostan === true ? vykreslene : 0;
  if (trebaPodklad(filter) && !podklad) {
    await nacitajPodklad().catch(ohlas);
    if (moje !== hladanie) return;
  }
  $("vymaz").hidden = !$("hladaj").value;
  const slova = bezDiakritiky($("hladaj").value).split(/\s+/).filter(Boolean);
  ukazane = osoby.filter((o) => slova.every((s) => o.kluc.includes(s)) && prejdeFiltrom(o, filter));
  nakresliFilter();
  nakresliAbecedu(slova.length === 0);
  $("pocet").textContent = slova.length || filtruje() ? `${ukazane.length} z ${pocetOsob(osoby.length)}` : pocetOsob(osoby.length);
  vykreslene = 0;
  $("osoby").replaceChildren();
  if (ukazane.length) {
    do dokresli(); while (vykreslene < Math.min(bolo, ukazane.length));
    $("osoby").scrollTop = poloha;
  } else $("osoby").append(p("p", { class: "udaj tlmeny" }, filtruje() ? "Filtru nikto nevyhovuje. Skús niektorý zrušiť." : "Nikto taký tu nie je. Skús kratšiu časť mena."));
}

const pismeno = (o) => (o.surname ? bezDiakritiky(o.surname.trim())[0]?.toUpperCase() ?? "" : "Bez priezviska");

/** Veľký rodokmeň sa kreslí po častiach, ako sa posúva zoznam. */
function dokresli() {
  const dalsie = ukazane.slice(vykreslene, vykreslene + 200);
  let posledne = vykreslene ? pismeno(ukazane[vykreslene - 1]) : null;
  const kus = document.createDocumentFragment();
  for (const o of dalsie) {
    if (pismeno(o) !== posledne) kus.append(p("div", { class: "pismeno" }, (posledne = pismeno(o))));
    kus.append(p("button", { class: "osoba", "data-id": o.id, "aria-current": o.id === otvorena && "true", klik: () => prejdi(o.id) },
      p("span", { class: `znak ${o.sex}` }),
      p("span", {}, p("b", {}, o.meno), roky(o) && p("small", {}, roky(o)))));
  }
  $("osoby").append(kus);
  vykreslene += dalsie.length;
}

/** Písmená vpravo na rýchly skok. Pri hľadaní a v malom rodokmeni by len zavadzali. */
function nakresliAbecedu(ano) {
  const pismena = ano && ukazane.length > 40 ? [...new Set(ukazane.map(pismeno))].filter((x) => x.length === 1) : [];
  $("abeceda").hidden = pismena.length < 6;
  $("abeceda").replaceChildren(...pismena.map((x) => p("span", {}, x)));
}

function skocNaPismeno(x) {
  const najdi = () => [...$("osoby").querySelectorAll(".pismeno")].find((e) => e.textContent === x);
  while (!najdi() && vykreslene < ukazane.length) dokresli();
  const e = najdi();
  // nadpis je prilepený hore, jeho polohu prezradí až prvá osoba pod ním
  if (e) $("osoby").scrollTop = e.nextElementSibling.offsetTop - e.offsetHeight;
}

/** Nová obrazovka v histórii; `hlbka` vie, koľko krokov je späť na úvod. */
function vojdi(stav) {
  // výsuvný zoznam nie je miesto, na ktoré sa človek vracia: nová obrazovka ho nahradí
  if (history.state?.stav === "panel") {
    $("rodokmen").classList.remove("s-panelom");
    return void history.replaceState({ ...stav, hlbka: history.state.hlbka }, "");
  }
  history.pushState({ ...stav, hlbka: (history.state?.hlbka ?? 0) + 1 }, "");
}

// ── výsuvný zoznam nad kartou (na výšku) ───────────────────────────────────
const panelOtvoreny = () => $("rodokmen").classList.contains("s-panelom");
function otvorPanel() {
  vojdi({ stav: "panel", id: otvorena });
  $("rodokmen").classList.add("s-panelom");
  const kde = () => $("osoby").querySelector(".osoba[aria-current]");
  if (ukazane.some((o) => o.id === otvorena)) while (!kde() && vykreslene < ukazane.length) dokresli();
  kde()?.scrollIntoView({ block: "center" });
}

// ── karta osoby ────────────────────────────────────────────────────────────
async function prejdi(id) {
  if (!(await smiemOdist())) return;
  if (id === otvorena && $("rodokmen").classList.contains("s-kartou")) return void (panelOtvoreny() && history.back());
  vojdi({ stav: "osoba", id });
  ukazOsobu(id);
}

let polohaKarty = 0; // kde bola karta pred otvorením formulára

/** Šípka hore ide rovno na zoznam. Po osobách sa vracia gesto Späť. */
const naZoznam = () => history.go(1 - history.state.hlbka);

async function ukazOsobu(id) {
  const moja = ++ziadost;
  let k;
  try {
    k = await invoke("karta", { id });
  } catch (e) {
    return void ohlas(e);
  }
  if (moja !== ziadost || !strom || formular) return;
  // po zmene tej istej osoby ostať tam, kde človek bol
  const poloha = id !== otvorena ? 0 : $("karta").querySelector(".hlavicka") ? $("karta").scrollTop : polohaKarty;
  polohaKarty = 0;
  otvorena = id;
  kartaOsoby = k;
  oznac();
  const tl = (znak, meno, klik, trieda = "") => p("button", { class: `ikona ${trieda}`, "aria-label": meno, title: meno, klik }, ikona(znak));
  const obsah = p("div", { class: "obsah" }, obsahKarty(k));
  const casti = [...new Set([...obsah.querySelectorAll("[data-skok]")].map((e) => e.dataset.skok))];
  $("karta").replaceChildren(
    p("div", { class: "hlava" },
      p("div", { class: "lista" },
        tl("spat", "Späť na zoznam", naZoznam, "len-telefon"),
        tl("panel", "Zoznam osôb", otvorPanel, "len-telefon"),
        p("span", { class: "vypln" }),
        tl("strom", "Strom", () => otvorStrom(id)),
        k.locked
          ? tl("zamok", "Osoba je zamknutá", () => ozvena("Osoba je zamknutá. Odomkneš ju v ponuke ⋮.", false), "zamknute")
          : tl("odomkni", "Odomknutá osoba, zamknúť", () => zmenKartu("zamkni_osobu", { id, zamknuta: true })),
        !k.locked && tl("uprav", "Upraviť osobu", () => upravOsobu(k)),
        tl("ponuka", "Ponuka osoby", () => ponukaOsoby(k))),
      casti.length > 2 && p("nav", { class: "casti", "aria-label": "Časti karty" }, casti.map((c) =>
        p("button", { "data-cast": c, klik: () => skocNaCast(c) }, c)))),
    obsah);
  $("rodokmen").classList.remove("s-formularom");
  $("rodokmen").classList.add("s-kartou");
  // až keď je karta viditeľná, inak nemá rozmery
  $("karta").scrollTop = poloha;
  oznacCast();
}

const prvaCast = (c) => $("karta").querySelector(`[data-skok="${c}"]`);
const vyskaHlavy = () => $("karta").querySelector(".hlava").getBoundingClientRect().bottom;
let skokDo = 0; // kým beží posun po ťuknutí, zvýraznenie neprebliká cez časti po ceste
function skocNaCast(c) {
  const mierka = $("karta").querySelector(".hlava").getBoundingClientRect().height / $("karta").querySelector(".hlava").offsetHeight || 1;
  skokDo = Date.now() + 700;
  const top = (prvaCast(c).getBoundingClientRect().top - vyskaHlavy()) / mierka;
  // plynulý posun cez celú dlhú kartu by len zdržiaval
  const plynule = Math.abs(top) < 1500 && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  $("karta").scrollBy({ top, behavior: plynule ? "smooth" : "auto" });
  zvyrazniCast(c);
}
function zvyrazniCast(c) {
  for (const b of $("karta").querySelectorAll(".casti button")) {
    const je = b.dataset.cast === c;
    if (je === b.hasAttribute("aria-current")) continue;
    b.toggleAttribute("aria-current", je);
    if (je) b.parentElement.scrollTo({ left: b.offsetLeft - 40, behavior: "smooth" });
  }
}
/** Zvýrazní časť, ktorú je práve vidieť hore. */
function oznacCast() {
  if (Date.now() < skokDo || !$("karta").querySelector(".casti")) return;
  const hranica = vyskaHlavy() + 60;
  zvyrazniCast([...$("karta").querySelectorAll("[data-skok]")].filter((e) => e.getBoundingClientRect().top <= hranica).at(-1)?.dataset.skok);
}

/** Zvýrazní v zozname osobu z karty. */
function oznac() {
  for (const e of $("osoby").querySelectorAll(".osoba")) {
    if (+e.dataset.id === otvorena) e.setAttribute("aria-current", "true");
    else e.removeAttribute("aria-current");
  }
}

const udaj = (nazov, ...text) => p("div", { class: "udaj" }, p("dt", {}, nazov), p("dd", {}, ...text));
const oddiel = (nadpis, ...obsah) => {
  const deti = obsah.flat().filter(Boolean);
  return deti.length > 0 && p("section", { class: "oddiel" }, p("h2", {}, nadpis), deti);
};
const zoznamUdajov = (udaje) => udaje.length > 0 && p("dl", {}, udaje);

/** Názov a text udalosti, rovnaký na karte aj v PDF. */
function udalostText(u) {
  const popis = (d) => POPISY.details[`${d.kind}.${u.kind}`] ?? POPISY.details[d.kind] ?? d.kind;
  const riadky = [
    [u.date, u.place].filter(Boolean).join(", "),
    u.description,
    ...u.details.map((d) => `${popis(d)}: ${d.value}`),
    u.unverified && `neoverené${u.verify_note ? `: ${u.verify_note}` : ""}`,
    u.citations.length && tvar(u.citations.length, "prameň", "pramene", "prameňov"),
  ].filter(Boolean);
  return [POPISY.events[u.kind] ?? u.kind, riadky.join("\n") || "bez podrobností"];
}
/** Miesto pochovania, ktoré je hrobom, má vlastnú časť; pri pohrebe ostane dátum a zvyšok. */
const udalostiNaKarte = (k) => !k.hrob ? k.events : k.events.map((u) => (u.kind === "burial" ? { ...u, place: "" } : u))
  .filter((u) => u.kind !== "burial" || u.date || u.description || u.details.length || u.unverified || u.citations.length);
/** Na karte sa miesto dá ťuknúť: navigácia alebo mapa. Rovnako prameň: celý zápis. */
function udalost(u) {
  const odkaz = (text, klik) => p("button", { type: "button", class: "text-odkaz", klik }, text);
  const n = u.citations.length;
  const zapisy = n > 0 && odkaz(tvar(n, "prameň", "pramene", "prameňov"), () => zapisyUdaja(u.citations));
  const [nazov, vsetko] = udalostText({ ...u, citations: [] });
  const text = n && vsetko === "bez podrobností" ? "" : vsetko;
  const zaciatok = u.date ? `${u.date}, ` : "";
  const zvysok = !u.place || !text.startsWith(zaciatok + u.place) ? [text]
    : [zaciatok, odkaz(u.place, () => ponukaMiesta(u.place)), text.slice((zaciatok + u.place).length)];
  return udaj(nazov, ...[...zvysok, zapisy && text && "\n", zapisy].filter(Boolean));
}
function nazovUdaja(a) {
  const n = /^custom(\d+)$/.exec(a.kind);
  return a.label ?? POPISY.attributes[a.kind] ?? (n ? `Vlastný údaj ${n[1]}` : a.kind);
}
/** Ikona pri nadpise časti. Názov má len pre čítačku obrazovky a dlhé podržanie. */
const priNadpise = (k, [znak, nazov, klik]) => !k.locked && p("button", { type: "button", class: "ikona pero", "aria-label": nazov, title: nazov, klik }, ikona(znak));
/** Menší nadpis v časti, prípadne s ikonou. */
const podnadpis = (k, text, tlacidlo) => p("h3", {}, p("span", {}, text), tlacidlo && priNadpise(k, tlacidlo));

const NAZVY_MIEN = { Birth: "Rodné meno", Married: "Meno po sobáši", Nickname: "Prezývka", Primary: "Ďalšie meno" };
const celeMeno = (m) => [m.prefix_title, m.given, m.surname, m.suffix_title].filter(Boolean).join(" ");

function pribuzny(o, vztah) {
  return p("button", { class: "osoba", klik: () => prejdi(o.id) },
    o.portrait ? p("img", { class: "portret", src: obrazok(o.portrait), alt: "" }) : p("span", { class: `znak ${o.sex}` }),
    p("span", {}, p("b", {}, o.name || "Bez mena"),
      (vztah || roky(o)) && p("small", {}, [vztah, roky(o)].filter(Boolean).join("  "))));
}

/** Koho k osobe pridať. Rodič sa ponúka, len kým niektorý chýba. */
async function upravRodicov(k) {
  if (!chybajuciRodic(k)) return vazby(k);
  const v = await vyberMoznost("Rodičia", [{ ikona: "pridaj", text: "Pridať rodiča" }, { ikona: "vazby", text: "Rodinné väzby", popis: "Druh rodičovstva, odpojenie" }]);
  if (v === 0) await koho(k, ["rodic", "matka"]);
  else if (v === 1) await vazby(k);
}

async function koho(k, iba) {
  const rodic = chybajuciRodic(k);
  const ponuka = [
    ...(rodic ? [["rodic", rodic.sex === "Male" ? "Otec" : "Matka"]] : []),
    ...(rodic && !k.parents.length ? [["matka", "Matka"]] : []), // bez rodičov sa dá začať ktorýmkoľvek
    ["partner", "Partner"], ["dieta", "Dieťa"],
    ["surodenec", "Súrodenec"], ...(vlastniRodicia(k).length ? [["nevlastny", "Nevlastný súrodenec"]] : [])].filter(([druh]) => !iba || iba.includes(druh));
  if (ponuka.length === 1) return pridajPribuzneho(k, ponuka[0][0]);
  const v = await vyberMoznost("Koho pridať?", ponuka.map(([, text]) => text));
  if (v !== null) await pridajPribuzneho(k, ponuka[v][0]);
}

const podlaPohlavia = (o, on, ona) => ({ Male: on, Female: ona })[o.sex] ?? "";
const vztahRodica = (v) => ({ adopted: ", adopcia", step: ", nevlastný vzťah", foster: ", pestún" })[v] ?? "";
/** Časť karty: názov do lišty a pri odomknutej osobe ikony, ktorými sa časť mení. */
function cast(nazov, e, k, ...tlacidla) {
  if (!e) return e;
  e.dataset.skok = nazov;
  e.querySelector("h2").append(...tlacidla.filter(Boolean).map((t) => priNadpise(k, t)).filter(Boolean));
  return e;
}

const krokyPonuky = () => [
  [{ ikona: "vrat", text: "Krok späť", popis: historia.undo ?? "Zatiaľ nič", vypnute: !historia.undo, trieda: "pol" }, () => krok(true)],
  [{ ikona: "znova", text: "Znova", popis: historia.redo ?? "Zatiaľ nič", vypnute: !historia.redo, trieda: "pol" }, () => krok(false)],
];
async function zPonuky(nadpis, moznosti) {
  const v = await vyberMoznost(nadpis, moznosti.map(([m]) => m));
  if (v !== null) await moznosti[v][1]();
}

/** Ponuka na karte: len to, čo sa týka tejto osoby. */
async function ponukaOsoby(k) {
  historia = await invoke("historia").catch(() => ({}));
  const id = k.person.id;
  const maVazby = k.unions.length > 0 || k.parents.some((r) => r.father || r.mother);
  await zPonuky(k.person.name || "Bez mena", [
    k.locked && [{ ikona: "odomkni", text: "Odomknúť osobu", popis: "Potom sa dá upravovať" }, () => zmenKartu("zamkni_osobu", { id, zamknuta: false })],
    !k.locked && [{ ikona: "pridaj", text: "Pridať príbuzného" }, () => koho(k)],
    !k.locked && maVazby && [{ ikona: "vazby", text: "Rodinné väzby", popis: "Druh rodičovstva, odpojenie príbuzného" }, () => vazby(k)],
    ...krokyPonuky(),
    id === uvodnaOsoba
      ? [{ ikona: "domov", text: "Zrušiť úvodnú osobu", popis: "Rodokmeň sa bude otvárať na zozname" }, () => nastavUvodnu(null)]
      : [{ ikona: "domov", text: "Nastaviť ako úvodnú osobu", popis: "Rodokmeň sa bude otvárať na nej" }, () => nastavUvodnu(id)],
    osoby.length > 1 && [{ ikona: "zluc", text: "Zlúčiť s inou osobou", popis: "Keď je v rodokmeni zapísaná dvakrát" }, () => zlucSInou(k)],
    [{ ikona: "pdf", text: "Karta do PDF", popis: "Strom do PDF uložíš priamo v strome" }, () => exportKarty(k)],
    !k.locked && osoby.length > 1 && [{ ikona: "kos", text: "Odstrániť osobu", trieda: "odstranit" }, () => zmazOsobu(k)],
  ].filter(Boolean));
}

async function zmenKartu(prikaz, udaje) {
  try {
    const z = await invoke(prikaz, udaje);
    prevezmi(z);
    ozvena(z.historia.undo);
    obnovKartu();
  } catch (e) {
    await ohlas(e);
  }
}

/** Zmena alebo zrušenie väzby. Osoby ostávajú v rodokmeni. */
async function vazby(k) {
  const id = k.person.id, ja = k.person.name || "Bez mena", meno = (o) => o.name || "Bez mena";
  const zoznam = [
    ...k.parents.flatMap((r) => [
      r.father && { o: r.father, vztah: "otec", rodic: r.father.id, dieta: id, rodina: r.family_id, druh: r.father_relation },
      r.mother && { o: r.mother, vztah: "matka", rodic: r.mother.id, dieta: id, rodina: r.family_id, druh: r.mother_relation }]),
    ...k.unions.flatMap((z) => [
      z.partner && { o: z.partner, vztah: "partner", rodina: z.family_id, deti: z.children.length },
      ...z.children.map((d) => ({ o: d, vztah: podlaPohlavia(d, "syn", "dcéra") || "dieťa", rodic: id, dieta: d.id, rodina: z.family_id, druhy: z.partner }))]),
  ].filter(Boolean);
  const v = await vyberMoznost("Ktorú väzbu zmeniť?", zoznam.map((x) => ({ text: meno(x.o), popis: x.vztah })));
  if (v === null) return;
  const x = zoznam[v];
  if (x.vztah === "partner") {
    const ano = await okno({
      nadpis: `Odpojiť: ${meno(x.o)}?`,
      text: `Zruší sa partnerstvo s osobou ${ja}.${x.deti ? ` Spoločné deti (${x.deti}) ostanú zapísané len pri osobe ${ja}.` : ""} Obe osoby v rodokmeni ostanú.`,
      ano: "Odpojiť", nie: "Ponechať",
    });
    if (ano) await zmenKartu("odpoj", { vazba: { partner: { rodina: x.rodina, osoba: x.o.id } } });
    return;
  }
  const dieta = x.dieta === id ? ja : meno(x.o), rodic = x.dieta === id ? meno(x.o) : ja;
  const druhy = [["birth", "Vlastný rodič"], ["adopted", "Adoptívny rodič"], ["step", "Nevlastný rodič"], ["foster", "Pestún"]];
  const u = await vyberMoznost(`${rodic} je pre osobu ${dieta}:`, [
    ...druhy.map(([kod, text]) => ({ text, popis: kod === x.druh && "teraz", ikona: "vazby" })),
    { text: "Odpojiť", popis: `${dieta} už nebude mať rodiča ${rodic}`, ikona: "odpoj" },
    ...(x.druhy ? [{ text: "Odpojiť od oboch rodičov", popis: `${rodic} a ${meno(x.druhy)}`, ikona: "odpoj" }] : []),
  ]);
  if (u === null) return;
  if (u < 4) await zmenKartu("vztah_dietata", { dieta: x.dieta, rodina: x.rodina, rodic: x.rodic, vztah: druhy[u][0] });
  else if (u === 4) await zmenKartu("odpoj", { vazba: { rodic: { dieta: x.dieta, rodina: x.rodina, rodic: x.rodic } } });
  else await zmenKartu("odpoj", { vazba: { dieta: { rodina: x.rodina, dieta: x.dieta } } });
}

function obsahKarty(k) {
  const o = k.person;
  const hlavne = k.names.find((m) => m.kind === "Primary") ?? k.names[0];
  const ineMena = k.names.filter((m) => m !== hlavne && celeMeno(m))
    .map((m) => udaj(NAZVY_MIEN[m.kind] ?? "Ďalšie meno", celeMeno(m)));
  const rodic = chybajuciRodic(k);
  // tlačidlá len raz: pri rodine, z ktorej osoba pochádza
  const vlastna = k.parents.find((r) => r.relation === "birth") ?? k.parents[0];
  const pridajRodica = rodic && (vlastna
    ? ["pridaj", rodic.sex === "Male" ? "Pridať otca" : "Pridať matku", () => pridajPribuzneho(k, "rodic")]
    : ["pridaj", "Pridať rodiča", () => koho(k, ["rodic", "matka"])]);
  const pridajSurodenca = ["pridaj", "Pridať súrodenca", () => koho(k, ["surodenec", "nevlastny"])];
  const pridajPartnera = ["pridaj", "Pridať partnera", () => pridajPribuzneho(k, "partner")];
  const skupina = (nadpis, ludia, on, ona) => (ludia.length ? [p("h3", {}, nadpis), ...ludia.map((x) => pribuzny(x, podlaPohlavia(x, on, ona)))] : []);
  return [
    p("div", { class: "hlavicka" },
      o.portrait && p("button", { class: "portret-tlacidlo", "aria-label": "Portrét", klik: () => ponukaPortretu(k) },
        p("img", { src: obrazok(o.portrait), alt: `Portrét: ${o.name}` })),
      !o.portrait && !k.locked && k.media.some(jeObrazok) && p("button", { class: "portret-tlacidlo bez-portretu", "aria-label": "Vybrať portrét", klik: () => ponukaPortretu(k) }, ikona("osoba")),
      p("div", {}, p("h1", {}, (hlavne && celeMeno(hlavne)) || o.name || "Bez mena"),
        roky(o) && p("p", { class: "tlmeny" }, roky(o)),
        o.id === uvodnaOsoba && p("p", { class: "tlmeny uvodna" }, ikona("domov"), "Úvodná osoba"),
        k.groups.length > 0 && p("p", { class: "tlmeny" }, k.groups.join(", ")))),
    ...k.parents.map((r) => cast("Rodičia", oddiel(POPISY.relations[r.relation] || "Rodičia",
      r.father && pribuzny(r.father, `otec${vztahRodica(r.father_relation)}`),
      r.mother && pribuzny(r.mother, `matka${vztahRodica(r.mother_relation)}`)), k,
      r === vlastna && pridajRodica, ["vazby", "Upraviť: Rodičia", () => vazby(k)])),
    !vlastna && !k.locked && cast("Rodičia", oddiel("Rodičia", p("span", {})), k, pridajRodica),
    ...k.parents.map((r) => cast("Súrodenci", oddiel(r.relation === "birth" ? "Súrodenci" : `Súrodenci: ${(POPISY.relations[r.relation] ?? "").toLowerCase()}`,
      r.siblings.map((x) => pribuzny(x, podlaPohlavia(x, "brat", "sestra"))),
      skupina("Nevlastní po otcovi", r.paternal_half_siblings, "brat", "sestra"),
      skupina("Nevlastní po matke", r.maternal_half_siblings, "brat", "sestra"),
      r === vlastna && !k.locked && p("span", {})), k, r === vlastna && pridajSurodenca)),
    !vlastna && !k.locked && cast("Súrodenci", oddiel("Súrodenci", p("span", {})), k, pridajSurodenca),
    ...k.unions.map((z) => cast("Partneri a deti", oddiel(POPISY.unions[z.kind] ?? "Partneri",
      z.partner ? pribuzny(z.partner) : p("p", { class: "udaj tlmeny" }, "Partner nie je zapísaný"),
      zoznamUdajov(z.events.map(udalost)),
      (z.children.length > 0 || !k.locked) && podnadpis(k, "Deti",
        ["pridaj", k.unions.length > 1 && z.partner?.given ? `Pridať dieťa (${z.partner.given})` : "Pridať dieťa", () => pridajPribuzneho(k, "dieta", z)]),
      z.children.map((x) => pribuzny(x, podlaPohlavia(x, "syn", "dcéra"))),
      z === k.unions.at(-1) && !k.locked && podnadpis(k, "Ďalší partner", pridajPartnera)),
    k, ["uprav", "Upraviť vzťah a sobáš", () => upravZvazok(k, z)])),
    !k.unions.length && !k.locked && cast("Partneri a deti", oddiel("Partneri a deti",
      podnadpis(k, "Partner", pridajPartnera),
      podnadpis(k, "Deti", ["pridaj", "Pridať dieťa", () => pridajPribuzneho(k, "dieta")])), k),
    cast("Život", oddiel("Život", zoznamUdajov([...ineMena, ...udalostiNaKarte(k).map(udalost)]), hrobNaKarte(k)), k, ["uprav", "Upraviť: Život", () => upravOsobu(k, "Narodenie")]),
    cast("Údaje", oddiel("Ďalšie údaje", zoznamUdajov(k.attributes.map((a) => udaj(nazovUdaja(a), a.value)))), k, ["uprav", "Upraviť: Údaje", () => upravOsobu(k, "Ďalšie údaje a kontakty")]),
    cast("Poznámky", oddiel("Poznámky", k.notes.map((n) => p("p", { class: "udaj" }, n.kind === "registry" ? `Matriky: ${n.text}` : n.text))), k, ["uprav", "Upraviť: Poznámky", () => upravOsobu(k, "Poznámky")]),
    oddielPramenov(k),
    oddielFotiek(k),
  ].filter(Boolean);
}

// ── zmeny, súbor a zálohy ──────────────────────────────────────────────────
/** Pri rozpísanom formulári sa najprv spýta. */
async function smiemOdist() {
  if (formular?.zmeneny && !(await okno({ nadpis: "Zahodiť rozpísané zmeny?", ano: "Zahodiť", nie: "Pokračovať v písaní" }))) return false;
  formular = null;
  return true;
}

/** Po zmene prekreslí kartu; osoba mohla krokom späť zaniknúť. */
function obnovKartu() {
  if (otvorena === null) return;
  if (osoby.some((o) => o.id === otvorena)) ukazOsobu(otvorena);
  else history.back();
}

async function zmazOsobu(k) {
  const ano = await okno({
    nadpis: `Odstrániť: ${k.person.name || "bez mena"}?`,
    text: "Z rodokmeňa zmizne táto osoba a jej väzby. Rodičia, partneri a deti ostanú. Vrátiť sa to dá krokom späť, kým rodokmeň nezavrieš, potom zo zálohy.",
    ano: "Odstrániť", nie: "Ponechať",
  });
  if (!ano) return;
  try {
    const z = await invoke("zmaz_osobu", { id: k.person.id });
    prevezmi(z);
    ozvena(z.historia.undo);
    history.back(); // na predošlú osobu alebo na zoznam
  } catch (e) {
    await ohlas(e);
  }
}

async function krok(spat) {
  if (!(await smiemOdist())) return;
  try {
    const popis = spat ? historia.undo : historia.redo;
    prevezmi(await invoke("krok", { spat }));
    ozvena(`${spat ? "Vrátené" : "Znova"}: ${popis ?? ""}`, false);
    if (!$("prehlad").hidden) await obnovPrehlad();
    else obnovKartu();
  } catch (e) {
    await ohlas(e);
  }
}

/** Ponuka nad zoznamom: len to, čo sa týka celého rodokmeňa. */
async function ponuka() {
  historia = await invoke("historia").catch(() => ({}));
  await zPonuky(strom.nazov, [
    [{ ikona: "otvor", text: "Iný rodokmeň", popis: "Rovno na zoznam rodokmeňov" }, () => history.go(-history.state.hlbka)],
    ...krokyPonuky(),
    [{ ikona: "osoba", text: "Pridať osobu bez väzby", popis: "Príbuzných pridávaj radšej z karty osoby" }, pridajSamostatnu],
    [{ ikona: "uloz", text: "Uložiť súbor", popis: strom.neulozene ? "Pre počítač alebo ako záloha. Máš neuložené zmeny." : "Pre počítač alebo ako záloha" }, ulozSubor],
    [{ ikona: "pdf", text: "Export do GEDCOM", popis: "Pre iné rodokmeňové programy" }, exportGedcom],
    [{ ikona: "zalohy", text: "Zálohy", popis: "Vrátiť starší stav" }, zalohy],
    [{ ikona: "vymen", text: "Nahradiť novším súborom", popis: "Napríklad po úpravách v počítači" }, nahradSuborom],
    [{ ikona: "nastavenia", text: "Nastavenia", popis: "Zámok osôb, vzhľad, o programe" }, otvorNastavenia],
  ]);
}

async function ulozSubor() {
  try {
    praca("Ukladám súbor…");
    const ulozeny = await invoke("uloz_subor");
    praca();
    if (!ulozeny) return;
    strom = ulozeny;
    ozvena("Súbor je uložený", false);
  } catch (e) {
    praca();
    await ohlas(e);
  }
}

async function zalohy() {
  try {
    const vsetky = await invoke("zalohy");
    if (!vsetky.length) {
      await okno({ nadpis: "Zatiaľ žiadne zálohy", text: "Prvá vznikne sama tesne pred prvou zmenou." });
      return;
    }
    const v = await vyberMoznost("Ku ktorej zálohe sa vrátiť?", vsetky.map((z) => ({
      text: kedy(new Date(`${z.created.replace(" ", "T")}Z`)), popis: z.label && `stav ${z.label}` })));
    if (v === null) return;
    const ano = await okno({ nadpis: "Vrátiť sa k tejto zálohe?", text: "Dnešný stav sa odloží medzi zálohy, takže sa k nemu dá vrátiť.", ano: "Obnoviť", nie: "Zrušiť" });
    if (!ano) return;
    praca("Obnovujem…");
    const o = await invoke("obnov", { zaloha: vsetky[v].path });
    praca();
    prevezmi(o);
    ozvena("Rodokmeň je obnovený zo zálohy", false);
    obnovKartu();
  } catch (e) {
    praca();
    await ohlas(e);
  }
}

// ── ovládanie ──────────────────────────────────────────────────────────────
$("hladaj").addEventListener("input", hladaj);
$("vymaz").addEventListener("click", () => { $("hladaj").value = ""; hladaj(); $("hladaj").focus(); });
$("osoby").addEventListener("scroll", () => {
  const z = $("osoby");
  if (vykreslene < ukazane.length && z.scrollTop + z.clientHeight > z.scrollHeight - 800) dokresli();
});
$("filter").addEventListener("click", otvorFilter);
$("prehlady").addEventListener("click", async () => { if (await smiemOdist()) otvorPrehlad(); });
$("ponuka").addEventListener("click", async () => { 
  const pisalo = formular !== null;
  if (!(await smiemOdist())) return;
  if (pisalo) obnovKartu();
  ponuka();
});
for (const druh of ["pointerdown", "pointermove"]) {
  $("abeceda").addEventListener(druh, (e) => {
    if (druh === "pointerdown") $("abeceda").setPointerCapture(e.pointerId);
    else if (!$("abeceda").hasPointerCapture(e.pointerId)) return;
    const znak = [...$("abeceda").children].find((x) => e.clientY < x.getBoundingClientRect().bottom) ?? $("abeceda").lastElementChild;
    skocNaPismeno(znak.textContent);
  });
}
$("domov").addEventListener("click", async () => {
  if (await smiemOdist()) history.go(-(history.state?.hlbka ?? 1));
});

// Ťuknutie mimo okna ho zatvorí, okrem okna s rozpísaným textom. Vždy znamená „nič nerob“.
$("okno").addEventListener("click", (e) => {
  const d = $("okno");
  if (e.target !== d || d.querySelector("input[type=text], input[type=password]")) return;
  const r = d.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
});
$("clona").addEventListener("click", () => history.back());
$("karta").addEventListener("scroll", oznacCast, { passive: true });

// tlačidlo a gesto Späť na Androide idú cez históriu stránky
addEventListener("popstate", (e) => {
  const s = e.state;
  if (fotkaOtvorena && s?.stav !== "fotka") {
    if ($("okno").open) $("okno").close();
    return void zavriFotku();
  }
  if ($("okno").open) {
    $("okno").close();
    if (formular) return void vojdi({ stav: "formular", id: otvorena });
  }
  if (s?.stav === "prehlad") {
    if (formular?.zmeneny) {
      vojdi({ stav: "formular", id: otvorena });
      smiemOdist().then((ano) => { if (ano) history.back(); });
      return;
    }
    formular = null;
    const teraz = $("prehlad").hidden ? null : $("prehlad").dataset.pramen ?? "";
    if (teraz !== String(s.pramen ?? "")) obnovPrehlad();
    return;
  }
  zavriPrehlad();
  if (panelOtvoreny() && s?.stav !== "panel" && s?.stav !== "nastavenia") {
    $("rodokmen").classList.remove("s-panelom");
    if (s?.stav === "osoba" && s.id === otvorena) return;
  }
  if (s?.stav === "panel") {
    zavriNastavenia();
    if (!panelOtvoreny()) history.back();
    return;
  }
  if (s?.stav !== "nastavenia") {
    const bolo = !$("nastavenia").hidden;
    zavriNastavenia();
    // pod nastaveniami ostala pôvodná obrazovka, len sa mohol zmeniť názov údaja
    if (bolo && strom && s?.stav === "zoznam") return;
  } else return void history.back();
  if (!strom) return;
  if (s?.stav !== "strom") zavriStrom();
  if (formular) {
    if (!formular.zmeneny) formular = null;
    else {
      // krok späť už prebehol: vrátiť sa na formulár a spýtať sa
      vojdi({ stav: "formular", id: otvorena });
      smiemOdist().then((ano) => { if (ano) history.back(); });
      return;
    }
  }
  if (s?.stav === "formular" || s?.stav === "fotka") history.back(); // už zavretý formulár alebo fotka
  else if (s?.stav === "strom") {
    if (osoby.some((o) => o.id === s.id)) ukazStrom(s.id, s.smer);
    else history.back();
  } else if (s?.stav === "osoba") {
    if (osoby.some((o) => o.id === s.id)) ukazOsobu(s.id);
    else history.back(); // medzitým odstránená
  }
  else if (s?.stav === "zoznam") {
    ziadost++;
    otvorena = null;
    $("rodokmen").classList.remove("s-kartou", "s-formularom");
    // na tablete ostáva pravá strana viditeľná, formulár po zrušení nesmie
    $("karta").replaceChildren(p("p", { class: "vyzva" }, "Vyber osobu zo zoznamu"));
    oznac();
  } else uvod();
});

(async () => {
  nastavenia = { ...PREDVOLENE, ...(await invoke("nastavenia")) };
  pouziNastavenia();
  await uvod();
  if (nastavenia.start !== "posledny") return;
  const s = (await invoke("stromy")).find((x) => x.id === nastavenia.posledny);
  if (s) await otvor(s);
})().catch(ohlas);
