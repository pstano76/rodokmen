"use strict";
// Nastavenia zariadenia, otvoreného rodokmeňa a údaje o programe.

const PREDVOLENE = { vzhlad: "system", pismo: "bezne", start: "zoznam", posledny: null, podklad: true, dejiny: true };
let nastavenia = { ...PREDVOLENE };
const tmavySystem = matchMedia("(prefers-color-scheme: dark)");

function pouziNastavenia() {
  const h = document.documentElement.dataset;
  const tmava = nastavenia.vzhlad === "system" ? tmavySystem.matches : nastavenia.vzhlad === "tmavy";
  h.tema = tmava ? "tmava" : "svetla";
  // hodiny a ikony hore kreslí Android podľa seba, pri opačnom vzhľade pod ne patrí jeho podklad
  h.pas = tmava === tmavySystem.matches ? "" : tmavySystem.matches ? "tmavy" : "svetly";
  h.pismo = nastavenia.pismo;
}
tmavySystem.addEventListener("change", pouziNastavenia);
pouziNastavenia();

async function zmenNastavenie(zmena) {
  nastavenia = { ...nastavenia, ...zmena };
  pouziNastavenia();
  await invoke("uloz_nastavenia", { nastavenia }).catch(ohlas);
}

const NOVINKY = [
  "Pramene: zápisy z matrík a listín pri osobách, so snímkou, odkazom a prehľadom kníh",
  "Zdvojené osoby: vyhľadanie, porovnanie vedľa seba a zlúčenie",
  "Hrob osoby s polohou zo zariadenia alebo z fotky",
  "Historické udalosti na časovej osi, s vekom tých, ktorí vtedy žili",
  "Mapa miest z rodokmeňa a otvorenie miesta v navigácii",
  "Menej tlačidiel: pridávanie ikonou + pri nadpise, samostatná ponuka pre osobu a pre rodokmeň",
  "Prehľadnejšie: celá ponuka naraz, vymazanie hľadania jedným ťuknutím, pri viacerých partneroch vidieť, čie dieťa pridávaš",
  "Tlačidlá na pridanie dieťaťa, partnera, rodiča a súrodenca priamo na karte",
  "Export: GEDCOM pre iné programy, karta osoby a strom do PDF",
  "Prehľady: výročia, časová os, štatistiky",
  "Odobratý portrét ostane medzi fotkami a dá sa znova vybrať",
  "Ceruzka pri každej časti karty, odomykanie v ponuke, rýchly odchod na iný rodokmeň",
  "Zamknutie a odomknutie všetkých osôb naraz",
  "Karta: skok na časť karty, úpravy v jednej ikone, zámok ako ikona, výsuvný zoznam osôb na výšku",
  "Podrobné úpravy: všetky mená, svedkovia a krstní rodičia, kontakty, vlastné údaje, matriky, skupiny a overenie",
  "Rodinné väzby: súrodenci, adoptívni a nevlastní rodičia, odpojenie",
  "Filtre v zozname osôb",
  "Úvodná osoba, na ktorej sa rodokmeň otvorí",
  "Nastavenia: tmavý vzhľad, veľkosť písma",
];

function otvorNastavenia() {
  vojdi({ stav: "nastavenia" });
  ukazNastavenia();
}
function zavriNastavenia() {
  if ($("nastavenia").hidden) return;
  $("nastavenia").hidden = true;
  $("nastavenia").replaceChildren();
}

async function ukazNastavenia() {
  const verzia = await window.__TAURI__.app.getVersion();
  const vlastne = strom ? await invoke("vlastne_udaje").catch(() => []) : [];
  const zamknutych = strom ? await invoke("zamknutych").catch(() => 0) : 0;
  const uvodna = strom && osoby.find((o) => o.id === uvodnaOsoba);
  $("nastavenia").replaceChildren(
    p("div", { class: "lista" },
      p("button", { class: "ikona", "aria-label": "Späť", klik: () => history.back() }, ikona("spat")),
      p("h1", {}, "Nastavenia")),
    p("div", { class: "obsah" },
      strom && skupinaPoli("Tento rodokmeň",
        riadokNastavenia("Názov", strom.nazov, "Zmeniť", async () => {
          const nazov = await okno({ nadpis: "Názov rodokmeňa", pole: "Názov", hodnota: strom.nazov, ano: "Uložiť", nie: "Zrušiť" });
          if (nazov?.trim() && nazov.trim() !== strom.nazov) await zmenStrom("premenuj_strom", { nazov }, "Názov je zmenený");
        }),
        riadokNastavenia("Otvárať na osobe", uvodna?.meno ?? "Nenastavená", uvodna ? "Zrušiť" : null, () => nastavUvodnu(null)),
        !uvodna && p("p", { class: "tlmeny" }, "Nastavíš ju z otvorenej karty osoby v ponuke s tromi bodkami."),
        p("h3", {}, "Zámok osôb"),
        p("p", { class: "tlmeny" }, `Zamknutých ${zamknutych} z ${osoby.length}. Zamknutú osobu nejde omylom zmeniť, odomkneš ju v ponuke ⋮ na jej karte.`),
        p("div", { class: "akcie zamky" },
          zamknutych < osoby.length && p("button", { class: "tlacidlo", type: "button", klik: () => zmenStrom("zamkni_vsetky", { zamknut: true }, "Všetky osoby sú zamknuté") }, ikona("zamok"), "Zamknúť všetky"),
          zamknutych > 0 && p("button", { class: "tlacidlo", type: "button", klik: () => zmenStrom("zamkni_vsetky", { zamknut: false }, "Všetky osoby sú odomknuté") }, ikona("odomkni"), "Odomknúť všetky")),
        p("h3", {}, "Vlastné údaje"),
        p("p", { class: "tlmeny" }, "Pomenuj si až päť údajov, ktoré chceš viesť pri osobách, napríklad Prezývka domu."),
        vlastne.map((nazov, i) => nazov && riadokNastavenia(`Údaj ${i + 1}`, nazov, "Zmeniť", () => pomenujUdaj(i, nazov))),
        vlastne.includes("") && p("button", { class: "tlacidlo", type: "button", klik: () => pomenujUdaj(vlastne.indexOf(""), "") }, ikona("pridaj"), "Pridať vlastný údaj")),
      skupinaPoli("Vzhľad",
        prepinac("Farby", { system: "Podľa zariadenia", svetly: "Svetlé", tmavy: "Tmavé" }, nastavenia.vzhlad, (vzhlad) => zmenNastavenie({ vzhlad })),
        prepinac("Veľkosť písma", { bezne: "Bežná", vacsie: "Väčšia", najvacsie: "Najväčšia" }, nastavenia.pismo, (pismo) => zmenNastavenie({ pismo }))),
      skupinaPoli("Po spustení",
        prepinac("Ukázať", { zoznam: "Zoznam rodokmeňov", posledny: "Naposledy otvorený" }, nastavenia.start, (start) => zmenNastavenie({ start }))),
      skupinaPoli("Súkromie",
        p("p", {}, "Z rodokmeňa sa na internet nič neposiela, aplikácia nemá reklamy ani meranie. Mapa sťahuje len obrázky podkladu z OpenStreetMap, server pri tom vidí, ktorú oblasť si pozeráš. Dá sa to vypnúť priamo na mape. Poloha zariadenia sa zisťuje, len keď pri zapisovaní hrobu zvolíš Som pri hrobe, a ostane v rodokmeni. Rodokmene a zálohy sú len v tomto zariadení. Von sa dostane iba súbor, ktorý sám uložíš.")),
      skupinaPoli("O programe",
        p("p", {}, p("b", {}, `Rodokmeň ${verzia}`)),
        p("p", {}, "Nie je to oficiálna verzia Atavie. Databázu a prevody zabezpečuje jadro programu Atavia 2 (verzia 2.1.26), © Martin „Nethar“ Doležal. Obrazovky pre Android sú nové, od 27. 12. 2026."),
        p("p", {}, "Slobodný softvér pod licenciou GPL-3.0 alebo novšou, bez akejkoľvek záruky. Môžeš ho šíriť aj meniť podľa tejto licencie."),
        p("p", {}, "Podklad mapy © prispievatelia OpenStreetMap, licencia ODbL (openstreetmap.org/copyright). Polohy obcí: GeoNames, CC BY 4.0."),
        p("p", { class: "adresa" }, "Zdrojový kód: https://github.com/pstano76/rodokmen"),
        p("h3", {}, "Čo je nové"), p("ul", {}, NOVINKY.map((x) => p("li", {}, x))),
        p("button", { class: "tlacidlo", klik: licencie }, "Zobraziť licencie"))));
  $("nastavenia").hidden = false;
}

async function pomenujUdaj(i, nazov) {
  const novy = await okno({ nadpis: nazov ? `Vlastný údaj ${i + 1}` : "Nový vlastný údaj", pole: "Názov", hodnota: nazov, ano: "Uložiť", nie: "Zrušiť" });
  if (novy !== null && novy.trim() !== nazov) await zmenStrom("pomenuj_udaj", { cislo: i + 1, nazov: novy }, novy.trim() ? "Vlastný údaj je uložený" : "Vlastný údaj je zrušený");
}

const riadokNastavenia = (nazov, hodnota, akcia, klik) => p("div", { class: "nastavenie" },
  p("span", {}, p("small", {}, nazov), p("b", {}, hodnota)),
  akcia && p("button", { class: "tlacidlo", type: "button", "aria-label": `${akcia}: ${nazov}`, klik }, akcia));

async function zmenStrom(prikaz, udaje, popis) {
  try {
    const z = await invoke(prikaz, udaje);
    prevezmi(z);
    ozvena(popis, false);
    await ukazNastavenia();
  } catch (e) {
    await ohlas(e);
  }
}

async function nastavUvodnu(id) {
  try {
    strom = await invoke("uvodna_osoba", { osoba: id });
    uvodnaOsoba = id;
    ozvena(id === null ? "Úvodná osoba je zrušená" : "Rodokmeň sa bude otvárať na tejto osobe", false);
    if ($("nastavenia").hidden) obnovKartu();
    else await ukazNastavenia();
  } catch (e) {
    await ohlas(e);
  }
}
