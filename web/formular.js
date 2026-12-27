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
async function otvorFormular(nadpis, obsah, uloz, naKartu) {
  const zoznamMiest = await invoke("miesta").catch(() => []);
  const tlacidlo = p("button", { class: "tlacidlo hlavne", form: "formular" }, "Uložiť");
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
  vojdi({ stav: "formular", id: naKartu });
  $("rodokmen").classList.add("s-kartou", "s-formularom");
  $("karta").replaceChildren(
    p("div", { class: "lista" },
      p("button", { class: "ikona", type: "button", "aria-label": "Zrušiť úpravu", klik: () => history.back() }, "×"),
      p("h1", {}, nadpis), tlacidlo),
    form);
  $("karta").scrollTop = 0;
}

/** Polia osoby. Píše priamo do `u` (údaje na zápis), ostatné v ňom nechá tak. */
function poliaOsoby(u, zakladPriezviska) {
  const meno = najdi(u.names, "Primary", prazdneMeno);
  const rodne = najdi(u.names, "Birth", prazdneMeno);
  const narodenie = najdi(u.events, "birth", prazdnaUdalost);
  const umrtie = najdi(u.events, "death", prazdnaUdalost);
  const poznamka = najdi(u.notes, "note", (kind) => ({ kind, text: "" }));
  const priezvisko = pole("Priezvisko", meno.surname, (v) => { meno.surname = v; });
  let predvyplnene = zakladPriezviska === undefined ? null : meno.surname;

  const zije = p("input", { type: "checkbox", checked: u.living });
  zije.addEventListener("change", () => { u.living = zije.checked; });

  const ostatne = p("div", {});
  const riadok = (x) => p("div", { class: "udalost" }, p("h3", {}, POPISY.events[x.kind] ?? x.kind),
    JEDINE_UDALOSTI.includes(x.kind) ? null
      : pole(x.kind === "residence" ? "Podrobnosti" : POPISY.events[x.kind] ?? "Popis", x.description, (v) => { x.description = v; }),
    poleDatum(JEDINE_UDALOSTI.includes(x.kind) ? "Dátum" : "Obdobie", x), poleMiesto(x));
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
      p("label", { class: "zaskrtnutie" }, zije, p("span", {}, "Žije (po vyplnení úmrtia sa zruší samo)"))),
    skupinaPoli("Narodenie", poleDatum("Dátum", narodenie), poleMiesto(narodenie)),
    skupinaPoli("Úmrtie", poleDatum("Dátum", umrtie), poleMiesto(umrtie)),
    skupinaPoli("Ďalšie udalosti", ostatne, pridat),
    skupinaPoli("Poznámka", pole("Text", poznamka.text, (v) => { poznamka.text = v; }, { viac: true })),
  ];
}

const maMeno = (u) => u.names.some((m) => (m.given + m.surname).trim());

function upravOsobu(k) {
  const u = kartaNaZapis(k);
  return otvorFormular(`Upraviť: ${k.person.name || "bez mena"}`, [
    poliaOsoby(u),
    p("p", { class: "tlmeny" }, "Údaje, ktoré tu nevidíš (svedkovia, pramene, kontakty, skupiny), ostanú bez zmeny."),
  ], () => invoke("uprav_osobu", { id: k.person.id, udaje: u }), k.person.id);
}

/** Pridanie rodiča, partnera alebo dieťaťa: nová osoba, alebo niekto, kto už v rodokmeni je. */
async function pridajPribuzneho(k, druh) {
  let vztah = druh, sex, zaklad = "", nadpis;
  if (druh === "rodic") {
    const chyba = chybajuciRodic(k);
    if (!chyba) return;
    ({ sex, vztah } = chyba);
    zaklad = priezviskoRodicov(k);
    nadpis = sex === "Male" ? "Pridať otca" : "Pridať matku";
  } else if (druh === "partner") {
    sex = { Male: "Female", Female: "Male" }[k.person.sex] ?? "Unknown";
    nadpis = "Pridať partnera";
  } else {
    let zvazok = k.unions[0] ?? null;
    if (k.unions.length > 1) {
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
  const nova = p("div", {}, poliaOsoby(u, zaklad));
  let existujuca = null;
  const vysledky = p("div", {});
  const vyhladaj = (text) => {
    const slova = bezDiakritiky(text).split(/\s+/).filter(Boolean);
    existujuca = null;
    vysledky.replaceChildren(...(slova.length ? osoby.filter((o) => o.id !== k.person.id && slova.every((s) => o.kluc.includes(s))).slice(0, 30) : [])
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

function upravZvazok(k, z) {
  const udalosti = z.events.map(udalostNaZapis);
  const sobas = najdi(udalosti, "marriage", prazdnaUdalost);
  const rozvod = najdi(udalosti, "divorce", prazdnaUdalost);
  let druh = z.kind;
  const oRozvode = skupinaPoli("Rozvod", poleDatum("Dátum", rozvod), poleMiesto(rozvod));
  oRozvode.hidden = druh !== "divorced";
  return otvorFormular(`${k.person.name}${z.partner ? ` a ${z.partner.name}` : ""}`, [
    prepinac("Vzťah", { married: "Manželstvo", partners: "Partneri", divorced: "Rozvedení" }, druh, (v) => {
      druh = v;
      oRozvode.hidden = v !== "divorced";
    }),
    skupinaPoli("Sobáš", poleDatum("Dátum", sobas), poleMiesto(sobas)), oRozvode,
  ], () => invoke("uprav_zvazok", { rodina: z.family_id, druh, udalosti }), k.person.id);
}
