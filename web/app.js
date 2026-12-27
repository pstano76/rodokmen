"use strict";
const { invoke, convertFileSrc } = window.__TAURI__.core;
const $ = (id) => document.getElementById(id);

let strom = null; // otvorený rodokmeň
let osoby = []; // zoznam osôb zoradený podľa priezviska
let ukazane = []; // osoby po hľadaní
let vykreslene = 0;
let otvorena = null; // číslo osoby na karte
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
/** Výber z možností. Vráti poradie, alebo `null` pri zrušení. */
function vyberMoznost(nadpis, moznosti) {
  return new Promise((hotovo) => {
    const d = $("okno");
    let vybrane = null;
    d.replaceChildren(p("h2", {}, nadpis), p("div", { class: "moznosti" },
      moznosti.map((m, i) => {
        const { text, popis, vypnute } = typeof m === "string" ? { text: m } : m;
        return p("button", { class: "tlacidlo", disabled: !!vypnute, klik: () => { vybrane = i; d.close(); } }, text, popis && p("small", {}, popis));
      }),
      p("button", { class: "tlacidlo", klik: () => d.close() }, "Zrušiť")));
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
  const [stromy, verzia] = await Promise.all([invoke("stromy"), window.__TAURI__.app.getVersion()]);
  $("ozvena").hidden = true;
  strom = null;
  otvorena = null;
  $("rodokmen").hidden = true;
  $("uvod").hidden = false;
  $("uvod").replaceChildren(
    p("div", { class: "platno-uvod" }, p("h1", {}, "Rodokmeň"), p("div", { class: "vysivka" })),
    stromy.length
      ? p("div", { class: "stromy" }, stromy.map((s) =>
          p("div", { class: "strom" },
            p("button", { class: "otvor", klik: () => otvor(s) },
              p("strong", {}, s.nazov),
              p("span", {}, [s.osob ? pocetOsob(s.osob) : "", s.pridany && `pridaný ${kedy(new Date(s.pridany * 1000))}`, s.heslo && "s heslom"].filter(Boolean).join(", ")),
              s.neulozene && p("span", { class: "pozor" }, "Zmeny sú zatiaľ len v tomto zariadení")),
            p("button", { class: "ikona", "aria-label": `Odstrániť ${s.nazov}`, klik: () => odstran(s) }, "×"))))
      : p("p", {}, "Vyber súbor z Atavie (.atavia) alebo zo starého programu Ancestry (.rodz, .rodx, .rod)."),
    p("button", { class: `tlacidlo ${stromy.length ? "" : "hlavne"}`, id: "vyber", klik: vyber }, "Otvoriť súbor"),
    p("p", { class: "tlmeny" }, "Aplikácia si urobí vlastnú kópiu. Pôvodný súbor sa nezmení."),
    p("details", { class: "o-programe" },
      p("summary", {}, "O programe"),
      p("p", {}, `Verzia ${verzia}. Údaje ostávajú v tomto zariadení, kým ich sám neuložíš inam.`),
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
  prevezmi(o);
  $("osoby").scrollTop = 0;
  $("uvod").hidden = true;
  $("rodokmen").hidden = false;
  $("rodokmen").classList.remove("s-kartou", "s-formularom");
  $("karta").replaceChildren(p("p", { class: "vyzva" }, "Vyber osobu zo zoznamu"));
  otvorena = null;
  oznac();
  vojdi({ stav: "zoznam" });
  // na tablete rovno ukázať osobu, ktorú mal rodokmeň vybranú
  if (o.vybrana && matchMedia("(min-width: 840px)").matches) prejdi(o.vybrana);
}

/** `ostan`: po zmene údajov nechá zoznam tam, kde bol. */
function hladaj(ostan) {
  const poloha = ostan === true ? $("osoby").scrollTop : 0;
  const bolo = ostan === true ? vykreslene : 0;
  const slova = bezDiakritiky($("hladaj").value).split(/\s+/).filter(Boolean);
  ukazane = osoby.filter((o) => slova.every((s) => o.kluc.includes(s)));
  nakresliAbecedu(slova.length === 0);
  $("pocet").textContent = slova.length ? `${ukazane.length} z ${pocetOsob(osoby.length)}` : pocetOsob(osoby.length);
  vykreslene = 0;
  $("osoby").replaceChildren();
  if (ukazane.length) {
    do dokresli(); while (vykreslene < Math.min(bolo, ukazane.length));
    $("osoby").scrollTop = poloha;
  } else $("osoby").append(p("p", { class: "udaj tlmeny" }, "Nikto taký tu nie je. Skús kratšiu časť mena."));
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
  const pismena = ano && osoby.length > 40 ? [...new Set(osoby.map(pismeno))].filter((x) => x.length === 1) : [];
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
  history.pushState({ ...stav, hlbka: (history.state?.hlbka ?? 0) + 1 }, "");
}

// ── karta osoby ────────────────────────────────────────────────────────────
async function prejdi(id) {
  if (!(await smiemOdist())) return;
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
  if (moja !== ziadost || !strom || formular) return;
  otvorena = id;
  oznac();
  $("karta").replaceChildren(
    p("div", { class: "lista" }, p("button", { class: "ikona", "aria-label": "Späť", klik: () => history.back() }, "←"),
      p("span", { class: "vypln" }), p("button", { class: "ikona", "aria-label": "Ponuka", klik: ponuka }, "⋮")),
    p("div", { class: "obsah" }, obsahKarty(k)));
  $("rodokmen").classList.remove("s-formularom");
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

/** Koho k osobe pridať. Rodič sa ponúka, len kým niektorý chýba. */
async function koho(k) {
  const rodic = chybajuciRodic(k);
  const ponuka = [
    ...(rodic ? [["rodic", rodic.sex === "Male" ? "Otec" : "Matka"]] : []), ["partner", "Partner"], ["dieta", "Dieťa"]];
  const v = await vyberMoznost("Koho pridať?", ponuka.map(([, text]) => text));
  if (v !== null) await pridajPribuzneho(k, ponuka[v][0]);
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
  return [
    p("div", { class: "hlavicka" },
      o.portrait && p("button", { class: "portret-tlacidlo", "aria-label": "Portrét", klik: () => ponukaPortretu(k) },
        p("img", { src: obrazok(o.portrait), alt: `Portrét: ${o.name}` })),
      p("div", {}, p("h1", {}, (hlavne && celeMeno(hlavne)) || o.name || "Bez mena"),
        roky(o) && p("p", { class: "tlmeny" }, roky(o)),
        k.groups.length > 0 && p("p", { class: "tlmeny" }, k.groups.join(", ")))),
    k.locked
      ? p("div", { class: "akcie" }, p("button", { class: "tlacidlo", klik: () => otvorStrom(k.person.id) }, "Strom"),
          p("p", { class: "tlmeny" }, "Osoba je zamknutá proti zmenám. Odomknúť ju ide v Atavii na počítači."))
      : p("div", { class: "akcie" },
          p("button", { class: "tlacidlo", klik: () => otvorStrom(k.person.id) }, "Strom"),
          p("button", { class: "tlacidlo", klik: () => upravOsobu(k) }, "Upraviť"),
          p("button", { class: "tlacidlo", klik: () => koho(k) }, "Pridať")),
    ...k.parents.map((r) => oddiel(POPISY.relations[r.relation] || "Rodičia a súrodenci",
      r.father && pribuzny(r.father, "otec"), r.mother && pribuzny(r.mother, "matka"),
      skupina("Súrodenci", r.siblings),
      skupina("Nevlastní súrodenci po otcovi", r.paternal_half_siblings),
      skupina("Nevlastní súrodenci po matke", r.maternal_half_siblings))),
    ...k.unions.map((z) => oddiel(POPISY.unions[z.kind] ?? "Partneri",
      z.partner ? pribuzny(z.partner) : p("p", { class: "udaj tlmeny" }, "Partner nie je zapísaný"),
      zoznamUdajov(z.events.map(udalost)),
      !k.locked && p("button", { class: "odkaz", klik: () => upravZvazok(k, z) }, "Upraviť vzťah a sobáš"),
      skupina("Deti", z.children))),
    oddiel("Život", zoznamUdajov([...ineMena, ...k.events.map(udalost)])),
    oddiel("Ďalšie údaje", zoznamUdajov(k.attributes.map((a) => udaj(vlastny(a), a.value)))),
    oddiel("Poznámky", k.notes.map((n) => p("p", { class: "udaj" }, n.kind === "registry" ? `Matriky: ${n.text}` : n.text))),
    oddielFotiek(k),
    !k.locked && osoby.length > 1 && p("button", { class: "odkaz nebezpecne", klik: () => zmazOsobu(k) }, "Odstrániť osobu"),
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
    obnovKartu();
  } catch (e) {
    await ohlas(e);
  }
}

async function ponuka() {
  historia = await invoke("historia").catch(() => ({}));
  const v = await vyberMoznost(strom.nazov, [
    { text: "Krok späť", popis: historia.undo ?? "Nie je čo vrátiť", vypnute: !historia.undo },
    { text: "Znova", popis: historia.redo ?? "Nie je čo zopakovať", vypnute: !historia.redo },
    { text: "Uložiť súbor", popis: strom.neulozene ? "Pre počítač alebo ako záloha. Máš neuložené zmeny." : "Pre počítač alebo ako záloha" },
    { text: "Zálohy", popis: "Vrátiť starší stav" },
    { text: "Nahradiť novším súborom", popis: "Napríklad po úpravách v počítači" },
  ]);
  if (v === 0 || v === 1) await krok(v === 0);
  else if (v === 2) await ulozSubor();
  else if (v === 3) await zalohy();
  else if (v === 4) await nahradSuborom();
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
$("osoby").addEventListener("scroll", () => {
  const z = $("osoby");
  if (vykreslene < ukazane.length && z.scrollTop + z.clientHeight > z.scrollHeight - 800) dokresli();
});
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

uvod().catch(ohlas);
