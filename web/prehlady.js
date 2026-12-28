"use strict";
// Prehľady nad celým rodokmeňom: výročia, časová os, štatistiky. Počíta ich jadro.

const ZALOZKY = { vyrocia: "Výročia", os: "Časová os", mapa: "Mapa", statistiky: "Štatistiky", pramene: "Pramene", zdvojene: "Zdvojené osoby" };
let zalozka = "vyrocia";
let prehladZiadost = 0;
const vyrociaVolby = { dni: "30", co: "" };
const osVolby = { okolo: null, mierka: null };

function dnesok() {
  const d = new Date();
  return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
}
const cislo = (n) => n.toLocaleString("sk", { maximumFractionDigits: 1 });

function otvorPrehlad(ktory = zalozka) {
  // časová os začne pri otvorenej osobe, celý rodokmeň je na ťuknutie
  osVolby.okolo = otvorena;
  osVolby.mierka = null;
  if (ktory !== "mapa") mapaVolby.pohlad = mapaVolby.vybrane = null;
  vojdi({ stav: "prehlad" });
  ukazPrehlad(ktory);
}
function zavriPrehlad() {
  prehladZiadost++;
  $("prehlad").hidden = true;
  delete $("prehlad").dataset.pramen;
  $("prehlad").replaceChildren();
}
/** Znova nakreslí to, čo patrí k miestu v histórii: záložku alebo otvorený prameň. */
const obnovPrehlad = () => history.state?.pramen ? ukazPramen(history.state.pramen) : ukazPrehlad();
function osobaZPrehladu(id) {
  zavriPrehlad();
  vojdi({ stav: "osoba", id });
  ukazOsobu(id);
}
const menoVPrehlade = (o) => p("button", { type: "button", class: "meno-odkaz", klik: () => osobaZPrehladu(o.id) }, o.name || "Bez mena");

async function ukazPrehlad(ktory = zalozka) {
  zalozka = ktory;
  const moja = ++prehladZiadost;
  const telo = p("div", { class: "telo-prehladu" }, p("p", { class: "tlmeny cakanie" }, "Počítam…"));
  delete $("prehlad").dataset.pramen;
  $("prehlad").replaceChildren(
    p("div", { class: "hlava" },
      p("div", { class: "lista" },
        p("button", { class: "ikona", "aria-label": "Späť", klik: () => history.back() }, ikona("spat")),
        p("h1", {}, "Prehľady")),
      p("nav", { class: "casti", "aria-label": "Prehľady" }, Object.entries(ZALOZKY).map(([k, text]) =>
        p("button", { "aria-current": k === ktory && "true", klik: () => ukazPrehlad(k) }, text)))),
    telo);
  $("prehlad").hidden = false;
  const zvolena = $("prehlad").querySelector(".casti [aria-current]");
  zvolena.parentElement.scrollLeft = zvolena.offsetLeft - 40;
  try {
    const obsah = await { vyrocia: obsahVyroci, os: obsahOsi, mapa: obsahMapy, statistiky: obsahStatistik, pramene: obsahPramenov, zdvojene: obsahZdvojenych }[ktory](telo);
    if (moja === prehladZiadost) telo.replaceChildren(...[obsah].flat().filter(Boolean));
    if (moja === prehladZiadost) telo.dispatchEvent(new Event("hotovo"));
  } catch (e) {
    if (moja === prehladZiadost) await ohlas(e);
  }
}

// ── výročia ────────────────────────────────────────────────────────────────
const CO_VYROCIA = {
  "": "Všetky", zijuci: "Žijúci", okruhle: "Okrúhle",
};
async function obsahVyroci() {
  const vsetky = await invoke("vyrocia", { dnes: dnesok(), dni: +vyrociaVolby.dni });
  const vidiet = vsetky.filter((v) => vyrociaVolby.co === "zijuci" ? v.living && v.kind !== "death" : vyrociaVolby.co === "okruhle" ? v.round : true);
  const kedyBude = (n) => (n === 0 ? "dnes" : n === 1 ? "zajtra" : `o ${n} dní`);
  let mesiac = null;
  return p("div", { class: "obsah" },
    prepinac("Obdobie", { 7: "Týždeň", 30: "30 dní", 365: "Rok" }, vyrociaVolby.dni, (v) => { vyrociaVolby.dni = v; ukazPrehlad(); }),
    prepinac("Ktoré", CO_VYROCIA, vyrociaVolby.co, (v) => { vyrociaVolby.co = v; ukazPrehlad(); }),
    p("p", { class: "pocet", role: "status" }, vidiet.length ? tvar(vidiet.length, "výročie", "výročia", "výročí") : "V tomto období žiadne výročie nie je."),
    vidiet.map((v) => {
      const novy = `${v.on.month}.${v.on.year}`;
      const nadpis = novy !== mesiac && p("h2", { class: "mesiac" }, new Date(v.on.year, v.on.month - 1, 1).toLocaleString("sk", { month: "long", year: "numeric" }));
      mesiac = novy;
      return [nadpis, p("div", { class: `vyrocie${v.days_until === 0 ? " dnes" : ""}` },
        p("span", { class: "den" }, p("b", {}, v.on.day), p("small", {}, kedyBude(v.days_until))),
        p("div", {}, v.persons.map((o, i) => [i > 0 && " a ", menoVPrehlade(o)]),
          p("p", { class: v.round ? "okruhle" : "tlmeny" }, v.label),
          p("p", { class: "tlmeny" }, v.date, v.divorced && ", rozvedení")))];
    }));
}

// ── časová os ──────────────────────────────────────────────────────────────
const RIADOK = 46;
async function obsahOsi(telo) {
  const okolo = osoby.some((o) => o.id === osVolby.okolo) ? osVolby.okolo : null;
  const t = await invoke("casova_os", { okolo });
  const volba = okolo !== null && prepinac("Koho ukázať", { blizki: osoby.find((o) => o.id === okolo).meno, vsetci: "Všetkých" }, "blizki", () => { osVolby.okolo = null; osVolby.mierka = null; ukazPrehlad(); });
  if (!t.persons.length) return p("div", { class: "obsah" }, volba, p("p", { class: "udaj tlmeny" }, "Na časovú os treba aspoň jeden rok narodenia, sobáša alebo úmrtia."));
  const od = Math.floor(Math.min(...t.persons.map((o) => o.from)) / 10) * 10;
  const po = Math.ceil(Math.max(...t.persons.map((o) => o.to)) / 10) * 10;
  const MIERKY = [1, 2, 4, 8, 16];
  osVolby.mierka ??= [...MIERKY].reverse().find((m) => (po - od) * m <= Math.max(innerWidth, 700)) ?? 1;
  const m = osVolby.mierka;
  const krok = [10, 20, 50, 100].find((k) => k * m >= 60) ?? 100;
  const x = (rok) => (rok - od) * m + 16;
  const dejiny = pasDejin(nastavenia.dejiny ? await dejinyPre(od, po) : [], x, t.persons);
  const hore = 36 + dejiny.vyska;
  const poradie = new Map(t.persons.map((o, i) => [o.id, i]));
  const rokySobasa = new Map();
  for (const s of t.marriages) if (s.year !== null) for (const id of [s.a, s.b]) rokySobasa.set(id, [...(rokySobasa.get(id) ?? []), s.year]);
  const roky = [];
  for (let r = Math.ceil(od / krok) * krok; r <= po; r += krok) roky.push(r);
  const letopocet = (o) => `${o.from_estimated ? "asi " : ""}${Math.floor(o.from)} – ${o.living ? "žije" : `${o.to_estimated ? "asi " : ""}${Math.floor(o.to)}`}`;
  const zmen = (o) => { osVolby.mierka = MIERKY[MIERKY.indexOf(m) + o]; ukazPrehlad(); };
  const plocha = p("div", { class: "os-plocha", style: `width:${x(po) + 180}px;height:${t.persons.length * RIADOK + hore + 4}px;--krok:${krok * m}px;--posun:${x(roky[0])}px` },
    p("div", { class: "os-roky" }, roky.map((r) => p("span", { style: `left:${x(r)}px` }, r))),
    dejiny.prvky,
    t.persons.map((o) => p("button", {
      class: `os-osoba ${{ M: "muz", F: "zena" }[o.sex] ?? ""}`, "data-id": o.id, "aria-current": o.id === okolo && "true",
      style: `top:${poradie.get(o.id) * RIADOK + hore}px;left:${x(o.from)}px`, klik: () => osobaZPrehladu(o.id),
    }, p("span", {}, p("b", {}, o.name || "Bez mena"), " ", p("small", {}, letopocet(o))),
      p("i", { class: `${o.from_estimated ? "od-asi " : ""}${o.to_estimated ? "do-asi" : ""}`, style: `width:${Math.max((o.to - o.from) * m, 4)}px` }),
      (rokySobasa.get(o.id) ?? []).map((r) => p("em", { style: `left:${(r - o.from) * m}px` })))));
  const zapnute = p("input", { type: "checkbox", checked: nastavenia.dejiny });
  zapnute.addEventListener("change", async () => { await zmenNastavenie({ dejiny: zapnute.checked }); ukazPrehlad(); });
  const posuv = p("div", { class: "os-posuv", tabindex: "0" }, plocha);
  telo.addEventListener("hotovo", () => {
    const ja = plocha.querySelector("[aria-current]") ?? plocha.querySelector(".os-osoba");
    posuv.scrollTo(ja.offsetLeft - 16, ja.offsetTop - (posuv.clientHeight + hore) / 2);
  }, { once: true });
  return [p("div", { class: "obsah os-ovladanie" }, volba,
    p("div", { class: "os-mierka" }, p("label", { class: "zaskrtnutie" }, zapnute, p("span", {}, "Historické udalosti")),
      p("span", {}),
      p("button", { class: "ikona", "aria-label": "Oddialiť", disabled: m === MIERKY[0], klik: () => zmen(-1) }, ikona("uber")),
      p("button", { class: "ikona", "aria-label": "Priblížiť", disabled: m === MIERKY.at(-1), klik: () => zmen(1) }, ikona("pridaj"))),
    p("p", { class: "tlmeny" }, `${pocetOsob(t.persons.length)}${t.skipped ? `, bez dátumov ${t.skipped}` : ""}. Prerušovaná čiara je odhad, krížik sobáš.`)),
    posuv];
}

// ── štatistiky ─────────────────────────────────────────────────────────────
/** Vodorovné pruhy s hodnotou pri každom. Jedna farba, dĺžka od nuly. */
function pruhy(polozky) {
  const najviac = Math.max(1, ...polozky.map(([, n]) => n));
  return p("div", { class: "pruhy" }, polozky.map(([nazov, n]) => p("div", {},
    p("span", {}, nazov), p("i", { style: `--podiel:${n / najviac}` }), p("b", {}, n))));
}
async function obsahStatistik() {
  const s = await invoke("statistika", { dnes: dnesok() });
  const dlazdica = (n, text) => p("div", {}, p("b", {}, n), p("span", {}, text));
  const vek = (nazov, a) => a && udaj(nazov, menoVPrehlade(a.person), `, ${a.age}`);
  const priemer = (nazov, n, pocet) => n !== null && udaj(nazov, `${cislo(n)} roka (z ${pocet} osôb)`);
  const rekordy = (r) => udaj(r.label, r.value, ...r.persons.flatMap((o, i) => [i ? " a " : ": ", menoVPrehlade(o)]));
  const mesiace = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleString("sk", { month: "long" }));
  const rebricek = (nadpis, r) => r.length > 0 && [p("h3", {}, nadpis), pruhy(r.map((x) => [x.name, x.count]))];
  const h = s.highlights;
  return p("div", { class: "obsah" },
    p("div", { class: "dlazdice" }, dlazdica(s.people, "osôb"), dlazdica(s.living, "žijúcich"), dlazdica(s.men, "mužov"), dlazdica(s.women, "žien"),
      dlazdica(s.families, "rodín"), dlazdica(s.marriages, "manželstiev"), dlazdica(s.generations, "generácií"), dlazdica(s.places, "miest")),
    s.ignored_old_living > 0 && p("p", { class: "tlmeny" }, `Bez úmrtia, ale staršie než 110 rokov: ${s.ignored_old_living}. Medzi žijúcich sa nerátajú.`),
    s.groups.filter((g) => g.count).map((g) => oddiel(g.label, zoznamUdajov([
      priemer("Priemerná dĺžka života", g.avg_lifespan, g.lifespan_count),
      priemer("Priemerný vek pri prvom sobáši", g.avg_first_marriage, g.first_marriage_count),
      priemer("Priemerný vek pri prvom dieťati", g.avg_first_child, g.first_child_count),
      vek("Dožil sa najviac", g.oldest_deceased), vek("Najstarší žijúci", g.oldest_living), vek("Najmladší žijúci", g.youngest_living),
    ].filter(Boolean)))),
    s.births.centuries.length > 0 && oddiel("Narodenia podľa storočí", p("div", { class: "udaj" }, pruhy(s.births.centuries.filter((c) => !c.gap).map((c) => [c.label, c.count])),
      p("p", { class: "tlmeny" }, `Známy rok narodenia má ${pocetOsob(s.births.total)}.`))),
    oddiel("Narodenia podľa mesiacov", p("div", { class: "udaj" }, pruhy(mesiace.map((m, i) => [m, s.months[i][0]])))),
    oddiel("Rekordy", zoznamUdajov([...s.records, ...h.family_records.flatMap((g) => g.records)].map(rekordy))),
    oddiel("Najčastejšie", p("div", { class: "udaj" }, rebricek("Mužské mená", h.male_names), rebricek("Ženské mená", h.female_names), rebricek("Povolania", h.occupations))));
}
