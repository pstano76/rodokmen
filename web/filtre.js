"use strict";
// Filtre zoznamu osôb. Platia, kým sa nezrušia alebo sa neotvorí iný rodokmeň.

const BEZ_FILTRA = { pohlavie: "", zije: "", od: "", po: "", miesto: "", skupina: "", chyba: "" };
const CHYBAJUCE = {
  rodicia: "Bez oboch rodičov", rodic: "Chýba aspoň jeden rodič", narodenie: "Bez dátumu narodenia", miesto: "Bez miesta narodenia",
  fotka: "Bez fotky", neoverene: "Neoverené údaje",
};
let filter = { ...BEZ_FILTRA };
let podklad = null; // údaje na filtre z kariet, `null` = načítať znova

const filtruje = () => Object.values(filter).some(Boolean);
const trebaPodklad = (f) => !!(f.miesto || f.skupina || (f.chyba && f.chyba !== "narodenie"));
/** Rok zo začiatku i konca textu: „1890“, „okolo 1890“, „12.3.1890“, aj trojciferné roky. */
const rokNarodenia = (o) => { const r = /(?:^|[^\d])(\d{3,4})(?!\d)/.exec(o.birth ?? ""); return r ? +r[1] : null; };

function prejdeFiltrom(o, f) {
  if (f.pohlavie && o.sex !== f.pohlavie) return false;
  if (f.zije && o.living !== (f.zije === "ano")) return false;
  if (f.od || f.po) {
    const rok = rokNarodenia(o);
    if (rok === null || (f.od && rok < +f.od) || (f.po && rok > +f.po)) return false;
  }
  if (f.chyba === "narodenie" && o.birth) return false;
  if (!trebaPodklad(f)) return true;
  const u = podklad?.osoby.get(o.id);
  if (!u) return false;
  if (f.miesto && !u.miesta.some((m) => bezDiakritiky(m).includes(bezDiakritiky(f.miesto.trim())))) return false;
  if (f.skupina && !u.skupiny.includes(+f.skupina)) return false;
  return { rodicia: u.rodicov === 0, rodic: u.rodicov < 2, miesto: !u.miesto_narodenia, fotka: !u.fotka, neoverene: u.neoverene }[f.chyba] ?? true;
}

async function nacitajPodklad() {
  const p1 = await invoke("podklad");
  podklad = { osoby: new Map(p1.osoby.map((x) => [x.id, x])), skupiny: p1.skupiny };
}

function popisFiltra(f) {
  return [
    ["pohlavie", { Male: "Muži", Female: "Ženy", Unknown: "Neznáme pohlavie" }[f.pohlavie]],
    ["zije", { ano: "Žijúci", nie: "Zomrelí" }[f.zije]],
    ["od", f.od && `Narodení od ${f.od}`], ["po", f.po && `Narodení do ${f.po}`],
    ["miesto", f.miesto && `Miesto: ${f.miesto}`],
    ["skupina", f.skupina && `Skupina: ${podklad?.skupiny.find((s) => s.id === +f.skupina)?.nazov ?? ""}`],
    ["chyba", CHYBAJUCE[f.chyba]],
  ].filter(([, text]) => text);
}

function nakresliFilter() {
  const polozky = popisFiltra(filter);
  $("filter").setAttribute("aria-pressed", String(polozky.length > 0));
  $("filtre").hidden = !polozky.length;
  $("filtre").replaceChildren(...polozky.map(([kluc, text]) =>
    p("button", { class: "stitok", "aria-label": `Zrušiť filter ${text}`, klik: () => { filter[kluc] = ""; hladaj(); } }, text, ikona("zavri"))));
}

async function otvorFilter() {
  try {
    praca("Pripravujem filtre…");
    await nacitajPodklad();
  } catch (e) {
    praca();
    return void ohlas(e);
  }
  praca();
  const f = { ...filter };
  const pocet = p("p", { class: "pocet", role: "status" });
  const prepocitaj = () => {
    const n = osoby.filter((o) => prejdeFiltrom(o, f)).length;
    pocet.textContent = `Vyhovuje ${n} z ${pocetOsob(osoby.length)}`;
  };
  const nastav = (kluc) => (v) => { f[kluc] = v; prepocitaj(); };
  const vyberPole = (nazov, kluc, moznosti) => {
    const s = p("select", {}, moznosti.map(([hodnota, text]) => p("option", { value: hodnota, selected: String(hodnota) === f[kluc] }, text)));
    s.addEventListener("change", () => nastav(kluc)(s.value));
    return p("label", { class: "pole" }, p("span", {}, nazov), s);
  };
  const rok = (nazov, kluc) => pole(nazov, f[kluc], (v) => nastav(kluc)(v.replace(/\D/g, "")), { inputmode: "numeric", maxlength: 4 });
  const d = $("okno");
  const form = p("form", { method: "dialog", class: "filtrovanie" }, p("h2", {}, "Filtrovať osoby"),
    prepinac("Pohlavie", { "": "Všetci", Male: "Muži", Female: "Ženy" }, f.pohlavie, nastav("pohlavie")),
    prepinac("Život", { "": "Všetci", ano: "Žijúci", nie: "Zomrelí" }, f.zije, nastav("zije")),
    p("div", { class: "dvojica" }, rok("Narodení od roku", "od"), rok("Narodení do roku", "po")),
    pole("Miesto narodenia, sobáša, pobytu…", f.miesto, nastav("miesto")),
    podklad.skupiny.length > 0 && vyberPole("Skupina", "skupina", [["", "Všetky"], ...podklad.skupiny.map((s) => [s.id, `${s.nazov} (${s.osob})`])]),
    vyberPole("Čo treba doplniť", "chyba", [["", "Nefiltrovať"], ...Object.entries(CHYBAJUCE)]),
    pocet,
    p("div", { class: "volby" },
      p("button", { type: "button", class: "tlacidlo", klik: () => { filter = { ...BEZ_FILTRA }; d.close(); hladaj(); } }, "Zrušiť filtre"),
      p("button", { class: "tlacidlo hlavne" }, "Ukázať")));
  form.addEventListener("submit", () => { filter = f; hladaj(); });
  d.replaceChildren(form);
  prepocitaj();
  d.showModal();
}
