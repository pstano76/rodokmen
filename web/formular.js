"use strict";
// Formuláre na zapisovanie. Kreslia sa na miesto karty osoby.

/** Otvorený formulár: `{ zmeneny, naKartu }`. Kým je otvorený, Späť sa najprv spýta. */
let formular = null;

const POHLAVIA = { Male: "Muž", Female: "Žena", Unknown: "Neznáme" };
const JEDINE_UDALOSTI = ["birth", "baptism", "confirmation", "death", "burial"];
const PONUKA_UDALOSTI = ["baptism", "residence", "occupation", "education", "confirmation", "burial"];

function pole(nazov, hodnota, zapis, moznosti = {}) {
  const { viac, ...dalsie } = moznosti;
  const vstup = p(viac ? "textarea" : "input", { autocomplete: "off", ...(viac ? { rows: 5 } : { type: "text" }), ...dalsie });
  vstup.value = hodnota;
  vstup.addEventListener("input", () => zapis(vstup.value));
  return p("label", { class: "pole" }, p("span", {}, nazov), vstup);
}

function poleDatum(nazov, udalost) {
  const rada = p("small", { class: "rada", role: "status" });
  const e = pole(nazov, udalost.date, (v) => { udalost.date = v; }, { placeholder: "napr. 12.3.1890, 1890, okolo 1890" });
  e.querySelector("input").addEventListener("change", async () => {
    rada.textContent = (await invoke("skontroluj_datum", { text: udalost.date }).catch(() => null)) ?? "";
  });
  e.append(rada);
  return e;
}
const poleMiesto = (udalost) => pole("Miesto", udalost.place, (v) => { udalost.place = v; }, { list: "miesta" });

function prepinac(nazov, moznosti, vybrane, zmena) {
  const meno = `volba-${nazov}`;
  return p("fieldset", { class: "prepinac" }, p("legend", {}, nazov),
    Object.entries(moznosti).map(([hodnota, text]) => {
      const r = p("input", { type: "radio", name: meno, value: hodnota, checked: hodnota === vybrane });
      r.addEventListener("change", () => zmena(hodnota));
      return p("label", {}, r, p("span", {}, text));
    }));
}

const skupinaPoli = (nadpis, ...deti) => p("section", { class: "oddiel policka" }, p("h2", {}, nadpis), deti);

/** Otvorí formulár. `uloz` vráti `Zmeneny`, alebo `null`, keď si to používateľ rozmyslel. */
/** `ukazNovu`: po uložení otvoriť kartu osoby zo zápisu namiesto návratu tam, odkiaľ formulár prišiel. */
async function otvorFormular(nadpis, obsah, uloz, naKartu, ukazNovu, ano = "Uložiť") {
  const zoznamMiest = await invoke("miesta").catch(() => []);
  const tlacidlo = p("button", { class: "tlacidlo hlavne", form: "formular" }, ano);
  const form = p("form", { id: "formular", class: "obsah" }, obsah,
    p("datalist", { id: "miesta" }, zoznamMiest.map((m) => p("option", { value: m }))),
    p("div", { class: "medzera" }));
  form.addEventListener("input", () => { if (formular) formular.zmeneny = true; });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (tlacidlo.disabled) return;
    tlacidlo.disabled = true;
    try {
      const vysledok = await uloz();
      if (!vysledok) return;
      formular = null;
      prevezmi(vysledok);
      ozvena(vysledok.historia.undo);
      if (ukazNovu) {
        history.replaceState({ ...history.state, stav: "osoba", id: vysledok.osoba }, "");
        return void ukazOsobu(vysledok.osoba);
      }
      history.back(); // popstate prekreslí kartu
    } catch (x) {
      await ohlas(x);
    } finally {
      tlacidlo.disabled = false;
    }
  });
  // pole pod prstom nesmie skončiť za klávesnicou
  form.addEventListener("focusin", (e) => {
    if (e.target.matches("input:not([type=radio],[type=checkbox]), textarea")) {
      setTimeout(() => e.target.closest(".pole")?.scrollIntoView({ block: "start", behavior: "smooth" }), 250);
    }
  });
  formular = { zmeneny: false };
  $("ozvena").hidden = true;
  polohaKarty = $("karta").querySelector(".hlavicka") ? $("karta").scrollTop : 0;
  vojdi({ stav: "formular", id: naKartu });
  $("rodokmen").classList.add("s-kartou", "s-formularom");
  $("karta").replaceChildren(
    p("div", { class: "lista" },
      p("button", { class: "ikona", type: "button", "aria-label": "Zrušiť úpravu", klik: () => history.back() }, ikona("zavri")),
      p("h1", {}, nadpis), tlacidlo),
    form);
  $("karta").scrollTop = 0;
}

// Údaje, ktoré Atavia ponúka pri jednotlivých udalostiach.
const PODROBNOSTI = {
  birth: ["midwife"], baptism: ["godparent", "officiant"], confirmation: ["godparent", "officiant"],
  death: ["cause", "last_rites"], burial: ["officiant"], marriage: ["officiant", "witness"],
};
const VIACNASOBNE = ["godparent", "witness"];
const velke = (t) => t.charAt(0).toUpperCase() + t.slice(1);

const odoberanie = (nazov, klik) => p("button", {
  type: "button", class: "odkaz odobrat",
  klik: () => { klik(); if (formular) formular.zmeneny = true; },
}, ikona("kos"), nazov);

/** Svedkovia, krstní rodičia, príčina úmrtia, overenie. Zbalené, kým v nich nič nie je. */
function podrobnosti(x, { popis, hlavna } = {}) {
  const nazov = (kind) => velke(POPISY.details[`${kind}.${x.kind}`] ?? POPISY.details[kind] ?? kind);
  const polia = p("div", {});
  const pridaj = (d) => {
    // prepísané meno už nemusí patriť osobe, na ktorú údaj odkazoval
    const e = pole(nazov(d.kind), d.value, (v) => { d.value = v; d.person = null; });
    e.dataset.druh = d.kind;
    const rovnake = polia.querySelectorAll(`[data-druh="${d.kind}"]`);
    if (rovnake.length) rovnake[rovnake.length - 1].after(e);
    else polia.append(e);
    return e;
  };
  x.details.forEach(pridaj);
  const druhy = PODROBNOSTI[x.kind] ?? [];
  const novy = (kind) => { const d = { kind, value: "", person: null }; x.details.push(d); return pridaj(d); };
  for (const kind of druhy) if (!x.details.some((d) => d.kind === kind)) novy(kind);

  const overit = p("input", { type: "checkbox", checked: x.unverified });
  const coOverit = pole("Čo treba overiť", x.verify_note, (v) => { x.verify_note = v; });
  coOverit.hidden = !x.unverified;
  overit.addEventListener("change", () => { x.unverified = overit.checked; coOverit.hidden = !overit.checked; });
  const jeHlavna = hlavna && p("input", { type: "checkbox", checked: x.primary, class: `hlavna-${x.kind}` });
  if (hlavna) jeHlavna.addEventListener("change", () => {
    if (jeHlavna.checked) {
      for (const y of hlavna) if (y.kind === x.kind) y.primary = false;
      for (const y of jeHlavna.form?.querySelectorAll(`.hlavna-${x.kind}`) ?? []) if (y !== jeHlavna) y.checked = false;
    }
    x.primary = jeHlavna.checked;
  });
  const plne = x.unverified || (popis && x.description) || x.details.some((d) => d.value);
  return p("details", { class: "podrobnosti", open: !!plne },
    p("summary", {}, "Podrobnosti a overenie"), polia,
    druhy.filter((k) => VIACNASOBNE.includes(k)).map((k) => p("button", {
      type: "button", class: "odkaz", klik: () => novy(k).querySelector("input").focus(),
    }, `Ďalší ${POPISY.details[k]}`)),
    popis && pole("Popis udalosti", x.description, (v) => { x.description = v; }),
    hlavna && p("label", { class: "zaskrtnutie" }, jeHlavna, p("span", {}, "Hlavný údaj, ak je ich viac")),
    p("label", { class: "zaskrtnutie" }, overit, p("span", {}, "Treba overiť")), coOverit);
}

/** Ďalšie mená: po sobáši, prezývka a všetko, čo sa nezmestí do hlavných polí. */
function dalsieMena(u, hlavne) {
  const NAZVY = { Married: "Meno po sobáši", Nickname: "Prezývka", Birth: "Ďalšie rodné meno", Primary: "Ďalšie meno" };
  const mena = p("div", {});
  const riadok = (m) => {
    const e = p("div", { class: "udalost" }, p("h3", {}, NAZVY[m.kind] ?? "Ďalšie meno"),
      p("div", { class: "dvojica" },
        pole(m.kind === "Nickname" ? "Prezývka" : "Krstné meno", m.given, (v) => { m.given = v; }),
        pole(m.kind === "Nickname" ? "Priezvisko k prezývke" : "Priezvisko po zmene", m.surname, (v) => { m.surname = v; })),
      odoberanie(`Odstrániť: ${NAZVY[m.kind] ?? "ďalšie meno"}`, () => { u.names.splice(u.names.indexOf(m), 1); e.remove(); }));
    return e;
  };
  for (const m of u.names) if (!hlavne.includes(m)) mena.append(riadok(m));
  const pridat = p("select", { "aria-label": "Pridať meno" }, p("option", { value: "" }, "Pridať ďalšie meno…"),
    ["Married", "Nickname"].map((k) => p("option", { value: k }, NAZVY[k])));
  pridat.addEventListener("change", () => {
    const m = prazdneMeno(pridat.value);
    pridat.value = "";
    u.names.push(m);
    const r = riadok(m);
    mena.append(r);
    r.querySelector(m.kind === "Married" ? ".pole + .pole input" : "input").focus();
  });
  return [mena, pridat];
}

const OSOBNE_UDAJE = ["citizenship", "nationality", "religion", "custom1", "custom2", "custom3", "custom4", "custom5", "email", "phone", "web"];
function dalsieUdaje(u, vlastne) {
  const nazov = (kind) => { const n = /^custom(\d)$/.exec(kind)?.[1]; return n ? vlastne[n - 1] || `Vlastný údaj ${n}` : POPISY.attributes[kind] ?? kind; };
  const klavesnica = { email: "email", phone: "tel", web: "url" };
  const polia = p("div", {});
  const riadok = (a) => pole(nazov(a.kind), a.value, (v) => { a.value = v; }, { inputmode: klavesnica[a.kind] });
  polia.append(...u.attributes.map(riadok));
  const pridat = p("select", { "aria-label": "Pridať údaj" }, p("option", { value: "" }, "Pridať údaj…"),
    OSOBNE_UDAJE.map((k) => p("option", { value: k }, nazov(k))));
  pridat.addEventListener("change", () => {
    const a = { kind: pridat.value, value: "" };
    pridat.value = "";
    u.attributes.push(a);
    const r = riadok(a);
    polia.append(r);
    r.querySelector("input").focus();
  });
  return [polia, pridat];
}

/** Zaškrtávanie skupín. `u.groups` sa pošle, len keď sa na skupiny siahlo. */
function vyberSkupin(u, skupiny, clenom) {
  const vybrane = new Set(clenom);
  const zoznam = p("div", {});
  const riadok = (s) => {
    const z = p("input", { type: "checkbox", checked: vybrane.has(s.id) });
    z.addEventListener("change", () => { vybrane[z.checked ? "add" : "delete"](s.id); u.groups = [...vybrane]; });
    return p("label", { class: "zaskrtnutie" }, z, p("span", {}, s.nazov));
  };
  zoznam.append(...skupiny.map(riadok));
  return [zoznam, p("button", { type: "button", class: "odkaz", klik: async () => {
    const nazov = await okno({ nadpis: "Nová skupina", pole: "Názov skupiny", hodnota: "", ano: "Vytvoriť", nie: "Zrušiť" });
    if (!nazov?.trim()) return;
    try {
      const mam = new Set((await invoke("skupiny")).map((s) => s.id));
      prevezmi(await invoke("nova_skupina", { nazov }));
      const nova = (await invoke("skupiny")).find((s) => !mam.has(s.id));
      vybrane.add(nova.id);
      u.groups = [...vybrane];
      if (formular) formular.zmeneny = true;
      zoznam.append(riadok(nova));
    } catch (e) {
      await ohlas(e);
    }
  } }, "Vytvoriť novú skupinu")];
}

/** Čo treba do formulára osoby načítať vopred. */
async function doFormulara(k) {
  const [vlastne, skupiny] = await Promise.all([invoke("vlastne_udaje"), invoke("skupiny")]);
  return { vlastne, skupiny, clenom: k?.group_ids ?? [] };
}

/** Polia osoby. Píše priamo do `u` (údaje na zápis), ostatné v ňom nechá tak. */
function poliaOsoby(u, zakladPriezviska, { vlastne, skupiny, clenom }) {
  const meno = najdi(u.names, "Primary", prazdneMeno);
  const rodne = najdi(u.names, "Birth", prazdneMeno);
  const narodenie = najdi(u.events, "birth", prazdnaUdalost);
  const umrtie = najdi(u.events, "death", prazdnaUdalost);
  const prazdnaPoznamka = (kind) => ({ kind, text: "" });
  const poznamka = najdi(u.notes, "note", prazdnaPoznamka);
  const matriky = najdi(u.notes, "registry", prazdnaPoznamka);
  const priezvisko = pole("Priezvisko", meno.surname, (v) => { meno.surname = v; });
  let predvyplnene = zakladPriezviska === undefined ? null : meno.surname;

  const zije = p("input", { type: "checkbox", checked: u.living });
  zije.addEventListener("change", () => { u.living = zije.checked; });

  const ostatne = p("div", {});
  const riadok = (x) => {
    const viackrat = !JEDINE_UDALOSTI.includes(x.kind);
    const e = p("div", { class: "udalost" }, p("h3", {}, POPISY.events[x.kind] ?? x.kind),
      viackrat && pole(x.kind === "residence" ? "Podrobnosti" : POPISY.events[x.kind] ?? "Popis", x.description, (v) => { x.description = v; }),
      poleDatum(viackrat ? "Obdobie" : "Dátum", x), poleMiesto(x),
      podrobnosti(x, { popis: !viackrat, hlavna: viackrat && u.events }),
      odoberanie(`Odstrániť: ${POPISY.events[x.kind] ?? x.kind}`, () => { u.events.splice(u.events.indexOf(x), 1); e.remove(); ponuka(); }));
    return e;
  };
  for (const x of u.events) if (x !== narodenie && x !== umrtie) ostatne.append(riadok(x));

  const pridat = p("select", { "aria-label": "Pridať udalosť" });
  const ponuka = () => pridat.replaceChildren(p("option", { value: "" }, "Pridať udalosť…"),
    ...PONUKA_UDALOSTI.filter((k) => !JEDINE_UDALOSTI.includes(k) || !u.events.some((x) => x.kind === k))
      .map((k) => p("option", { value: k }, POPISY.events[k])));
  ponuka();
  pridat.addEventListener("change", () => {
    if (!pridat.value) return;
    const x = prazdnaUdalost(pridat.value);
    u.events.push(x);
    const r = riadok(x);
    ostatne.append(r);
    ponuka();
    r.querySelector("input").focus();
  });

  return [
    skupinaPoli("Meno",
      prepinac("Pohlavie", POHLAVIA, u.sex, (v) => {
        u.sex = v;
        // predvyplnené priezvisko sa prispôsobí, kým ho nikto neprepísal
        if (predvyplnene !== null && meno.surname === predvyplnene) {
          meno.surname = predvyplnene = priezviskoPre(zakladPriezviska, v);
          priezvisko.querySelector("input").value = meno.surname;
        }
      }),
      pole("Meno", meno.given, (v) => { meno.given = v; }), priezvisko,
      pole("Rodné priezvisko", rodne.surname, (v) => { rodne.surname = v; }),
      p("div", { class: "dvojica" },
        pole("Titul pred", meno.prefix_title, (v) => { meno.prefix_title = v; }),
        pole("Titul za", meno.suffix_title, (v) => { meno.suffix_title = v; })),
      dalsieMena(u, [meno, rodne]),
      p("label", { class: "zaskrtnutie" }, zije, p("span", {}, "Žije (po vyplnení úmrtia sa zruší samo)"))),
    skupinaPoli("Narodenie", poleDatum("Dátum", narodenie), poleMiesto(narodenie), podrobnosti(narodenie, { popis: true })),
    skupinaPoli("Úmrtie", poleDatum("Dátum", umrtie), poleMiesto(umrtie), podrobnosti(umrtie, { popis: true })),
    skupinaPoli("Ďalšie udalosti", ostatne, pridat),
    skupinaPoli("Ďalšie údaje a kontakty", dalsieUdaje(u, vlastne)),
    skupinaPoli("Poznámky", pole("Poznámka", poznamka.text, (v) => { poznamka.text = v; }, { viac: true }),
      pole("Matriky", matriky.text, (v) => { matriky.text = v; }, { viac: true })),
    skupinaPoli("Skupiny", vyberSkupin(u, skupiny, clenom)),
  ];
}

const maMeno = (u) => u.names.some((m) => (m.given + m.surname).trim());

/** `naCast`: nadpis časti formulára, na ktorú sa má rovno posunúť. */
async function upravOsobu(k, naCast) {
  const u = kartaNaZapis(k);
  let navyse;
  try { navyse = await doFormulara(k); } catch (e) { return void ohlas(e); }
  await otvorFormular(`Upraviť: ${k.person.name || "bez mena"}`, poliaOsoby(u, undefined, navyse), () => invoke("uprav_osobu", { id: k.person.id, udaje: u }), k.person.id);
  if (!naCast) return;
  const nadpis = [...document.querySelectorAll("#formular h2")].find((h) => h.textContent === naCast);
  const lista = $("karta").querySelector(".lista").getBoundingClientRect();
  if (nadpis) $("karta").scrollBy(0, nadpis.parentElement.getBoundingClientRect().top - lista.bottom);
}

const najdiOsoby = (text, okrem) => {
  const slova = bezDiakritiky(text).split(/\s+/).filter(Boolean);
  return slova.length ? osoby.filter((o) => !okrem.includes(o.id) && slova.every((s) => o.kluc.includes(s))).slice(0, 30) : [];
};
/** Okno s hľadaním osoby. `navrhy` sa ukážu, kým sa nič nehľadá. Vráti osobu, alebo `null`. */
function vyberOsobu(nadpis, okrem, navrhy = [], uvod) {
  return new Promise((hotovo) => {
    const d = $("okno");
    let vybrana = null;
    const vysledky = p("div", { class: "najdene" });
    const ukaz = (text) => {
      const kto = text.trim() ? najdiOsoby(text, okrem) : navrhy;
      vysledky.replaceChildren(...kto.map((o) => p("button", { type: "button", class: "osoba", klik: () => { vybrana = o; d.close(); } },
        p("span", { class: `znak ${o.sex}` }), p("span", {}, p("b", {}, o.meno), roky(o) && p("small", {}, roky(o))))));
      if (!kto.length && text.trim()) vysledky.append(p("p", { class: "tlmeny" }, "Nikto taký tu nie je."));
    };
    ukaz("");
    d.replaceChildren(p("div", { class: "hlava-okna" }, p("h2", {}, nadpis),
      p("button", { class: "ikona", "aria-label": "Zrušiť", klik: () => d.close() }, ikona("zavri"))),
      uvod ? p("p", {}, uvod) : "", pole("Hľadať meno alebo rok", "", ukaz), vysledky);
    d.addEventListener("close", () => hotovo(vybrana), { once: true });
    d.showModal();
  });
}

/** Pridanie rodiča, partnera alebo dieťaťa: nová osoba, alebo niekto, kto už v rodokmeni je. */
/** `keZvazku`: zväzok, ku ktorému dieťa patrí, ak je už jasný. */
async function pridajPribuzneho(k, druh, keZvazku) {
  let vztah = druh, sex, zaklad = "", nadpis;
  if (druh === "rodic" || druh === "matka") {
    const chyba = chybajuciRodic(k);
    if (!chyba) return;
    ({ sex, vztah } = chyba);
    if (druh === "matka") sex = "Female"; // keď nie je zapísaný nikto, dá sa začať aj matkou
    zaklad = priezviskoRodicov(k);
    nadpis = sex === "Male" ? "Pridať otca" : "Pridať matku";
  } else if (druh === "partner") {
    sex = { Male: "Female", Female: "Male" }[k.person.sex] ?? "Unknown";
    nadpis = "Pridať partnera";
  } else if (druh === "surodenec" || druh === "nevlastny") {
    vztah = "sibling";
    sex = "Unknown";
    zaklad = rodnePriezvisko(k);
    nadpis = "Pridať súrodenca";
    if (druh === "nevlastny") {
      const rodicia = vlastniRodicia(k);
      const v = await vyberMoznost("Ktorého rodiča majú spoločného?", rodicia.map((r) => r.name || "Bez mena"));
      if (v === null) return;
      vztah = { half_sibling: { parent: rodicia[v].id } };
      nadpis = "Pridať nevlastného súrodenca";
      if (rodicia[v].sex !== "Male") zaklad = "";
    }
  } else {
    let zvazok = keZvazku ?? k.unions[0] ?? null;
    if (!keZvazku && k.unions.length) {
      const v = await vyberMoznost("Kto je druhý rodič?", [
        ...k.unions.map((z) => z.partner?.name || "Partner nie je zapísaný"), "Niekto iný, doplním neskôr"]);
      if (v === null) return;
      zvazok = k.unions[v] ?? null;
    }
    sex = "Unknown";
    vztah = { child: { family: zvazok?.family_id ?? null } };
    zaklad = priezviskoDietata(k, zvazok);
    nadpis = zvazok?.partner ? `Dieťa: ${k.person.name} a ${zvazok.partner.name}` : "Pridať dieťa";
  }

  const u = novaOsoba(sex, priezviskoPre(zaklad, sex));
  let navyse;
  try { navyse = await doFormulara(null); } catch (e) { return void ohlas(e); }
  const nova = p("div", {}, poliaOsoby(u, zaklad, navyse));
  let existujuca = null;
  const vysledky = p("div", {});
  const vyhladaj = (text) => {
    existujuca = null;
    vysledky.replaceChildren(...najdiOsoby(text, [k.person.id])
      .map((o) => {
        const r = p("input", { type: "radio", name: "existujuca" });
        r.addEventListener("change", () => { existujuca = o.id; });
        return p("label", { class: "osoba vyber" }, r, p("span", {}, p("b", {}, o.meno), roky(o) && p("small", {}, roky(o))));
      }));
  };
  const zRodokmena = p("div", { hidden: true },
    skupinaPoli("Osoba z rodokmeňa", pole("Hľadať meno alebo rok", "", vyhladaj), vysledky));
  let zdroj = "nova";
  return otvorFormular(nadpis, [
    prepinac("Koho pridať", { nova: "Novú osobu", existujuca: "Z rodokmeňa" }, zdroj, (v) => {
      zdroj = v;
      nova.hidden = v !== "nova";
      zRodokmena.hidden = v === "nova";
    }),
    nova, zRodokmena,
  ], async () => {
    if (zdroj === "nova" && !maMeno(u)) {
      await okno({ nadpis: "Chýba meno", text: "Vyplň aspoň meno alebo priezvisko." });
      return null;
    }
    if (zdroj !== "nova" && !existujuca) {
      await okno({ nadpis: "Nikto nie je vybraný", text: "Vyhľadaj osobu a ťukni na ňu." });
      return null;
    }
    let lenJemu = false;
    const surodenci = vztah === "parent" ? k.parents[0]?.siblings ?? [] : [];
    if (surodenci.length) {
      const v = await vyberMoznost(`Komu pridať rodiča? Súrodenci: ${surodenci.map((s) => s.name).join(", ")}`,
        ["Aj súrodencom", `Iba: ${k.person.name}`]);
      if (v === null) return null;
      lenJemu = v === 1;
    }
    return invoke("pridaj_pribuzneho", { osoba: k.person.id, vztah, lenJemu, zdroj: zdroj === "nova" ? { new: u } : { existing: existujuca } });
  }, k.person.id);
}

/** Osoba bez príbuzných, napríklad prvá v novej vetve. */
async function pridajSamostatnu() {
  const u = novaOsoba("Unknown", "");
  let navyse;
  try { navyse = await doFormulara(null); } catch (e) { return void ohlas(e); }
  return otvorFormular("Pridať osobu", poliaOsoby(u, undefined, navyse), async () => {
    if (!maMeno(u)) {
      await okno({ nadpis: "Chýba meno", text: "Vyplň aspoň meno alebo priezvisko." });
      return null;
    }
    return invoke("nova_osoba", { udaje: u });
  }, otvorena, true);
}

function upravZvazok(k, z) {
  const udalosti = z.events.map(udalostNaZapis);
  const sobas = najdi(udalosti, "marriage", prazdnaUdalost);
  const rozvod = najdi(udalosti, "divorce", prazdnaUdalost);
  let druh = z.kind;
  const oRozvode = skupinaPoli("Rozvod", poleDatum("Dátum", rozvod), poleMiesto(rozvod), podrobnosti(rozvod, { popis: true }));
  oRozvode.hidden = druh !== "divorced";
  return otvorFormular(`${k.person.name}${z.partner ? ` a ${z.partner.name}` : ""}`, [
    prepinac("Vzťah", { married: "Manželstvo", partners: "Partneri", divorced: "Rozvedení" }, druh, (v) => {
      druh = v;
      oRozvode.hidden = v !== "divorced";
    }),
    skupinaPoli("Sobáš", poleDatum("Dátum", sobas), poleMiesto(sobas), podrobnosti(sobas, { popis: true })), oRozvode,
    udalosti.filter((x) => x !== sobas && x !== rozvod).map((x) =>
      skupinaPoli(POPISY.events[x.kind] ?? x.kind, poleDatum("Dátum", x), poleMiesto(x), podrobnosti(x, { popis: true }))),
  ], () => invoke("uprav_zvazok", { rodina: z.family_id, druh, udalosti }), k.person.id);
}
