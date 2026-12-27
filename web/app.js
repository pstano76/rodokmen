"use strict";
const { invoke, convertFileSrc } = window.__TAURI__.core;
const $ = (id) => document.getElementById(id);

let strom = null; // otvorený rodokmeň
let osoby = []; // zoznam osôb zoradený podľa priezviska
let ukazane = []; // osoby po hľadaní
let vykreslene = 0;
let otvorena = null; // číslo osoby na karte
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
  e.append(...deti.flat().filter((d) => d != null && d !== false && d !== ""));
  return e;
}
const tvar = (n, jeden, dva, vela) => `${n} ${n === 1 ? jeden : n > 1 && n < 5 ? dva : vela}`;
const pocetOsob = (n) => tvar(n, "osoba", "osoby", "osôb");
const bezDiakritiky = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const abeceda = new Intl.Collator("sk", { numeric: true });
const obrazok = (id) => convertFileSrc(`${strom.id}/${id}`, "media");
const roky = (o) => [o.birth && `* ${o.birth}`, o.death && `† ${o.death}`].filter(Boolean).join("  ");

function praca(text) {
  $("praca-text").textContent = text ?? "";
  $("praca").hidden = !text;
}

/** Okno s otázkou. Vráti text z poľa, `true`, alebo `null` pri zrušení. */
function okno({ nadpis, text, pole, chyba, ano = "Rozumiem", nie }) {
  return new Promise((hotovo) => {
    const d = $("okno");
    const vstup = pole && p("input", { type: "password", "aria-label": pole, placeholder: pole, autocomplete: "off" });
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
const ohlas = (e) => okno({ nadpis: "Nepodarilo sa", text: e?.text ?? String(e) });

/** Zavolá príkaz a pri zaheslovanom rodokmeni si pýta heslo, kým nesedí alebo sa nezruší. */
async function sHeslom(prikaz, udaje, text) {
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
    heslo = await okno({ nadpis: "Rodokmeň má heslo", pole: "Heslo", chyba, ano: "Otvoriť", nie: "Zrušiť" });
    if (heslo === null) return null;
  }
}

// ── úvodná obrazovka ───────────────────────────────────────────────────────
async function uvod() {
  const stromy = await invoke("stromy");
  strom = null;
  otvorena = null;
  $("rodokmen").hidden = true;
  $("uvod").hidden = false;
  $("uvod").replaceChildren(
    p("h1", {}, "Rodokmeň"),
    stromy.length
      ? p("div", { class: "stromy" }, stromy.map((s) =>
          p("div", { class: "strom" },
            p("button", { class: "otvor", klik: () => otvor(s) },
              p("strong", {}, s.nazov),
              p("span", {}, [s.osob ? pocetOsob(s.osob) : "", s.heslo ? "s heslom" : ""].filter(Boolean).join(", "))),
            p("button", { class: "ikona", "aria-label": `Odstrániť ${s.nazov}`, klik: () => odstran(s) }, "×"))))
      : p("p", {}, "Vyber súbor z Atavie (.atavia) alebo zo starého programu Ancestry (.rodz, .rodx, .rod)."),
    p("button", { class: `tlacidlo ${stromy.length ? "" : "hlavne"}`, id: "vyber", klik: vyber }, "Otvoriť súbor"),
    p("p", { class: "tlmeny" }, "Aplikácia si urobí vlastnú kópiu. Pôvodný súbor sa nezmení."),
    p("details", { class: "o-programe" },
      p("summary", {}, "O programe"),
      p("p", {}, "Verzia 0.1.0, zatiaľ iba na prezeranie. Údaje ostávajú v tomto zariadení."),
      p("p", {}, "Nie je to oficiálna verzia Atavie. Databázu a prevody zabezpečuje jadro programu Atavia 2 (verzia 2.1.26), © Martin „Nethar“ Doležal. Obrazovky pre Android sú nové, od 27. 12. 2026."),
      p("p", {}, "Slobodný softvér pod licenciou GPL-3.0 alebo novšou, bez akejkoľvek záruky. Môžeš ho šíriť aj meniť podľa tejto licencie."),
      p("p", { class: "adresa" }, "Zdrojový kód: https://github.com/pstano76/rodokmen"),
      p("button", { class: "tlacidlo", klik: licencie }, "Zobraziť licencie")));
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
    if (o.upozornenia.length) await okno({ nadpis: "Prevod má upozornenia", text: o.upozornenia.join("\n") });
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
    text: "Odstráni sa len kópia v tejto aplikácii. Súbor, z ktorého vznikla, ostane.",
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
function ukazRodokmen(o) {
  strom = o.strom;
  osoby = o.osoby.map((x) => ({
    ...x,
    meno: [x.surname, x.given].filter(Boolean).join(" ") || "Bez mena",
    kluc: bezDiakritiky([x.given, x.surname, x.birth_surname, x.birth, x.death].filter(Boolean).join(" ")),
  })).sort((a, b) =>
    // osoby bez priezviska na koniec, rovnaké mená podľa narodenia
    !a.surname - !b.surname || abeceda.compare(a.surname, b.surname) || abeceda.compare(a.given, b.given)
    || (a.birth_sort ?? Infinity) - (b.birth_sort ?? Infinity) || a.id - b.id);
  $("nazov").textContent = strom.nazov;
  $("hladaj").value = "";
  $("uvod").hidden = true;
  $("rodokmen").hidden = false;
  $("rodokmen").classList.remove("s-kartou");
  $("karta").replaceChildren(p("p", { class: "vyzva" }, "Vyber osobu zo zoznamu"));
  otvorena = null;
  hladaj();
  vojdi({ stav: "zoznam" });
  // na tablete rovno ukázať osobu, ktorú mal rodokmeň vybranú
  if (o.vybrana && matchMedia("(min-width: 840px)").matches) ukazOsobu(o.vybrana);
}

function hladaj() {
  const slova = bezDiakritiky($("hladaj").value).split(/\s+/).filter(Boolean);
  ukazane = osoby.filter((o) => slova.every((s) => o.kluc.includes(s)));
  $("pocet").textContent = slova.length ? `${ukazane.length} z ${pocetOsob(osoby.length)}` : pocetOsob(osoby.length);
  vykreslene = 0;
  $("osoby").replaceChildren();
  $("osoby").scrollTop = 0;
  if (ukazane.length) dokresli();
  else $("osoby").append(p("p", { class: "udaj tlmeny" }, "Nikto taký tu nie je. Skús kratšiu časť mena."));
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

/** Nová obrazovka v histórii; `hlbka` vie, koľko krokov je späť na úvod. */
function vojdi(stav) {
  history.pushState({ ...stav, hlbka: (history.state?.hlbka ?? 0) + 1 }, "");
}

// ── karta osoby ────────────────────────────────────────────────────────────
function prejdi(id) {
  if (id === otvorena && $("rodokmen").classList.contains("s-kartou")) return;
  vojdi({ stav: "osoba", id });
  ukazOsobu(id);
}

async function ukazOsobu(id) {
  const moja = ++ziadost;
  let k;
  try {
    k = await invoke("karta", { id });
  } catch (e) {
    return void ohlas(e);
  }
  if (moja !== ziadost || !strom) return;
  otvorena = id;
  oznac();
  $("karta").replaceChildren(
    p("div", { class: "lista" }, p("button", { class: "ikona", "aria-label": "Späť", klik: () => history.back() }, "←")),
    p("div", { class: "obsah" }, obsahKarty(k)));
  $("karta").scrollTop = 0;
  $("rodokmen").classList.add("s-kartou");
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

function udalost(u) {
  const popis = (d) => POPISY.details[`${d.kind}.${u.kind}`] ?? POPISY.details[d.kind] ?? d.kind;
  const riadky = [
    [u.date, u.place].filter(Boolean).join(", "),
    u.description,
    ...u.details.map((d) => `${popis(d)}: ${d.value}`),
    u.unverified && `neoverené${u.verify_note ? `: ${u.verify_note}` : ""}`,
    u.citations.length && tvar(u.citations.length, "prameň", "pramene", "prameňov"),
  ].filter(Boolean);
  return udaj(POPISY.events[u.kind] ?? u.kind, riadky.join("\n") || "bez podrobností");
}

const NAZVY_MIEN = { Birth: "Rodné meno", Married: "Meno po sobáši", Nickname: "Prezývka", Primary: "Ďalšie meno" };
const celeMeno = (m) => [m.prefix_title, m.given, m.surname, m.suffix_title].filter(Boolean).join(" ");

function pribuzny(o, vztah) {
  return p("button", { class: "osoba", klik: () => prejdi(o.id) },
    o.portrait ? p("img", { class: "portret", src: obrazok(o.portrait), alt: "" }) : p("span", { class: `znak ${o.sex}` }),
    p("span", {}, p("b", {}, o.name || "Bez mena"),
      (vztah || roky(o)) && p("small", {}, [vztah, roky(o)].filter(Boolean).join("  "))));
}

function obsahKarty(k) {
  const o = k.person;
  const hlavne = k.names.find((m) => m.kind === "Primary") ?? k.names[0];
  const ineMena = k.names.filter((m) => m !== hlavne && celeMeno(m))
    .map((m) => udaj(NAZVY_MIEN[m.kind] ?? "Ďalšie meno", celeMeno(m)));
  const vlastny = (a) => {
    const n = /^custom(\d+)$/.exec(a.kind);
    return a.label ?? POPISY.attributes[a.kind] ?? (n ? `Vlastný údaj ${n[1]}` : a.kind);
  };
  const skupina = (nadpis, ludia) => (ludia.length ? [p("h3", {}, nadpis), ...ludia.map((x) => pribuzny(x))] : []);
  const fotky = k.media.length;
  return [
    p("div", { class: "hlavicka" },
      o.portrait && p("img", { src: obrazok(o.portrait), alt: `Portrét: ${o.name}` }),
      p("div", {}, p("h1", {}, (hlavne && celeMeno(hlavne)) || o.name || "Bez mena"),
        roky(o) && p("p", { class: "tlmeny" }, roky(o)),
        k.groups.length > 0 && p("p", { class: "tlmeny" }, k.groups.join(", ")))),
    ...k.parents.map((r) => oddiel(POPISY.relations[r.relation] || "Rodičia a súrodenci",
      r.father && pribuzny(r.father, "otec"), r.mother && pribuzny(r.mother, "matka"),
      skupina("Súrodenci", r.siblings),
      skupina("Nevlastní súrodenci po otcovi", r.paternal_half_siblings),
      skupina("Nevlastní súrodenci po matke", r.maternal_half_siblings))),
    ...k.unions.map((z) => oddiel(POPISY.unions[z.kind] ?? "Partneri",
      z.partner ? pribuzny(z.partner) : p("p", { class: "udaj tlmeny" }, "Partner nie je zapísaný"),
      zoznamUdajov(z.events.map(udalost)),
      skupina("Deti", z.children))),
    oddiel("Život", zoznamUdajov([...ineMena, ...k.events.map(udalost)])),
    oddiel("Ďalšie údaje", zoznamUdajov(k.attributes.map((a) => udaj(vlastny(a), a.value)))),
    oddiel("Poznámky", k.notes.map((n) => p("p", { class: "udaj" }, n.kind === "registry" ? `Matriky: ${n.text}` : n.text))),
    fotky > 0 && p("p", { class: "tlmeny" }, `${tvar(fotky, "fotka alebo dokument", "fotky alebo dokumenty", "fotiek alebo dokumentov")}. Zobrazenie pribudne v ďalšej verzii.`),
  ].filter(Boolean);
}

// ── ovládanie ──────────────────────────────────────────────────────────────
$("hladaj").addEventListener("input", hladaj);
$("osoby").addEventListener("scroll", () => {
  const z = $("osoby");
  if (vykreslene < ukazane.length && z.scrollTop + z.clientHeight > z.scrollHeight - 800) dokresli();
});
$("domov").addEventListener("click", () => history.go(-(history.state?.hlbka ?? 1)));

// tlačidlo a gesto Späť na Androide idú cez históriu stránky
addEventListener("popstate", (e) => {
  if ($("okno").open) $("okno").close();
  const s = e.state;
  if (!strom) return;
  if (s?.stav === "osoba") ukazOsobu(s.id);
  else if (s?.stav === "zoznam") {
    ziadost++;
    otvorena = null;
    $("rodokmen").classList.remove("s-kartou");
    oznac();
  } else uvod();
});

uvod().catch(ohlas);
