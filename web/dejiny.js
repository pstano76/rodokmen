"use strict";
// Historické udalosti na časovej osi.
// Základný výber a dátumy sú z Atavie 2 (© Martin „Nethar“ Doležal, GPL-3.0), doplnené o dejiny Slovenska.
// Zdroje doplnených dátumov sú v ZASADY_VYVOJA.md.

/** Názov, od, do, dôležitosť. Keď je tesno, prednosť na popis má vyššia dôležitosť. */
const DEJINY = [
  ["Príchod Cyrila a Metoda", "863", "", 3],
  ["Vznik Uhorského kráľovstva", "1000", "", 3],
  ["Vpád Tatárov", "1241-03", "1242-03", 3],
  ["Založenie Univerzity Karlovej", "1348", "", 2],
  ["Husitské vojny", "1419", "1436", 3],
  ["Bitka pri Moháči", "1526-08-29", "", 3],
  ["Tridsaťročná vojna", "1618-05-23", "1648-10-24", 3],
  ["Morová epidémia", "1679", "1680", 1],
  ["Povstanie Františka II. Rákociho", "1703", "1711-04-30", 2],
  ["Morová epidémia", "1713", "1715", 1],
  ["Vojny o rakúske dedičstvo", "1740-12-16", "1748-10-18", 1],
  ["Sedemročná vojna", "1756-08-29", "1763-02-15", 2],
  ["Tereziánsky urbár", "1767", "", 1],
  ["Veľký hladomor v českých krajinách", "1770", "1772", 1],
  ["Tolerančný patent", "1781", "", 1],
  ["Zrušenie nevoľníctva v českých krajinách", "1781-11-01", "", 2],
  ["Napoleonské vojny", "1803-05-18", "1815-11-20", 3],
  ["Cholera", "1831", "1832", 2],
  ["Štúrova spisovná slovenčina", "1843", "", 2],
  ["Revolúcia 1848 – 1849", "1848-03-11", "1849-08-13", 3],
  ["Zrušenie poddanstva v Uhorsku", "1848-04-11", "", 1],
  ["Zrušenie roboty v českých krajinách", "1848-09-07", "", 1],
  ["Založenie Matice slovenskej", "1863", "", 1],
  ["Prusko-rakúska vojna", "1866-06-14", "1866-08-23", 1],
  ["Cholera", "1866", "1867", 1],
  ["Rakúsko-uhorské vyrovnanie", "1867", "", 2],
  ["Cholera v Uhorsku", "1872", "1873", 1],
  ["Vysťahovalectvo do Ameriky", "1873", "1914-07-28", 2],
  ["1. svetová vojna", "1914-07-28", "1918-11-11", 4],
  ["Španielska chrípka", "1918", "1920", 2],
  ["Vznik Československa", "1918-10-28", "", 3],
  ["Hospodárska kríza", "1929-10", "1933", 2],
  ["Slovenský štát, Protektorát Čechy a Morava", "1939-03-14", "", 1],
  ["2. svetová vojna", "1939-09-01", "1945-05-08", 4],
  ["Slovenské národné povstanie", "1944-08-29", "1944-10-28", 2],
  ["Február 1948", "1948-02-25", "", 3],
  ["Menová reforma", "1953-06-01", "", 1],
  ["Okupácia vojskami Varšavskej zmluvy", "1968-08-21", "", 3],
  ["November 1989", "1989-11-17", "", 3],
  ["Vznik Slovenskej a Českej republiky", "1993-01-01", "", 3],
  ["Vstup do Európskej únie", "2004-05-01", "", 2],
  ["Euro na Slovensku", "2009-01-01", "", 1],
  ["Pandémia covidu", "2020-03-11", "2023-05-05", 3],
];

/** „RRRR“, „RRRR-MM“, „RRRR-MM-DD“ aj „D. M. RRRR“ na rok s desatinnou časťou a na text. */
function citajDen(text, koniec = false) {
  const s = String(text ?? "").trim();
  let r = /^(\d{3,4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(s), y, m, d;
  if (r) [, y, m, d] = r;
  else if ((r = /^(?:(\d{1,2})\.\s*)?(\d{1,2})\.\s*(\d{3,4})$/.exec(s))) [, d, m, y] = r;
  else return null;
  [y, m, d] = [+y, m ? +m : 0, d ? +d : 0];
  if (m > 12 || d > 31) return null;
  // bez mesiaca celý rok, bez dňa celý mesiac
  const rok = !m ? y + (koniec ? 1 : 0) : !d ? y + (koniec ? m : m - 1) / 12 : y + (m - 1) / 12 + (d - (koniec ? 0 : 1)) / 365;
  return { rok, text: [d, m, y].filter(Boolean).join(".") };
}

/** Udalosť na osi: `{ nazov, od, po, trva, kedy, vaha }`. Bez dátumu, ktorému rozumieme, sa vynechá. */
function dejinna(nazov, od, po, vaha) {
  const a = citajDen(od), b = po ? citajDen(po, true) : null;
  if (!nazov || !a) return null;
  const trva = !!b && b.rok > a.rok;
  return { nazov, od: a.rok, po: trva ? b.rok : citajDen(od, true).rok, trva, kedy: trva ? `${a.text} – ${b.text}` : a.text, vaha };
}

/** Udalosti pre rokmi ohraničenú os aj s tými, ktoré si používateľ zapísal v Atavii do súboru rodokmeňa. */
async function dejinyPre(od, po) {
  let vlastne = [];
  try {
    vlastne = JSON.parse((await invoke("udalosti_osi")) || "[]");
  } catch { /* cudzí tvar údaja os nepokazí */ }
  return [...DEJINY.map((x) => dejinna(...x)), ...(Array.isArray(vlastne) ? vlastne : []).map((x) => dejinna(x?.name, x?.from, x?.to, 5))]
    .filter((x) => x && x.po > od && x.od < po).sort((a, b) => a.od - b.od);
}

const RADOV_DEJIN = 2, VYSKA_DEJIN = 44;
/**
 * Rozloží popisy do radov. Čo sa nezmestí, pridá sa k najbližšiemu popisu ako „+2“;
 * po priblížení osi sa oddelí. `sirka(text)` meria popis, `x(rok)` je vodorovná poloha.
 */
function rozlozDejiny(udalosti, x, sirka) {
  const von = [];
  for (const u of [...udalosti].sort((a, b) => b.vaha - a.vaha || a.od - b.od)) {
    const zac = Math.max(2, x(u.od)), kon = zac + Math.max(44, sirka(u.nazov) + 44);
    const rad = Array.from({ length: RADOV_DEJIN }, (_, r) => r).find((r) => von.every((q) => q.rad !== r || kon + 4 <= q.zac || zac >= q.kon + 4));
    if (rad !== undefined) von.push({ rad, zac, kon, udalosti: [u] });
    else von.reduce((a, b) => (Math.abs(b.zac - zac) < Math.abs(a.zac - zac) ? b : a)).udalosti.push(u);
  }
  return von;
}

let meradlo = null;
function sirkaPopisu(text) {
  meradlo ??= document.createElement("canvas").getContext("2d");
  meradlo.font = `700 15px ${getComputedStyle(document.documentElement).getPropertyValue("--udaje") || "sans-serif"}`;
  return meradlo.measureText(text).width;
}

/** Pás s udalosťami nad osobami a ich tieň cez celú os. `vyska` je toľko radov, koľko treba. */
function pasDejin(udalosti, x, ludia) {
  const popisy = rozlozDejiny(udalosti, x, sirkaPopisu);
  const vyska = popisy.length ? (Math.max(...popisy.map((q) => q.rad)) + 1) * VYSKA_DEJIN : 0;
  return { vyska, prvky: popisy.length > 0 && [
    popisy.map((q) => p("i", { class: `os-doba ${q.udalosti[0].trva ? "" : "den"}`, style: `left:${q.zac}px;width:${q.udalosti[0].trva ? Math.max(3, x(q.udalosti[0].po) - q.zac) : 1}px` })),
    p("div", { class: "os-dejiny", style: `height:${vyska}px` }, popisy.sort((a, b) => a.zac - b.zac).map((q) => p("button", {
      type: "button", style: `left:${q.zac}px;top:${q.rad * VYSKA_DEJIN}px`, klik: () => ukazDejiny(q.udalosti, ludia),
      "aria-label": q.udalosti.map((u) => u.nazov).join(", "),
    }, p("span", {}, q.udalosti[0].nazov), q.udalosti.length > 1 && p("b", {}, `+${q.udalosti.length - 1}`)))),
  ] };
}

/** Kto vtedy žil a koľko mal rokov. */
function vtedyZili(u, ludia) {
  return ludia.filter((o) => o.from < u.po && o.to > u.od).sort((a, b) => a.from - b.from).map((o) => {
    const asi = o.from_estimated ? "asi " : "", rok = (r) => Math.floor(r), vnutri = (r) => u.trva && r >= u.od && r < u.po;
    const vek = o.from < u.od ? `${asi}${tvar(rok(u.od - o.from), "rok", "roky", "rokov")}` : "";
    return { id: o.id, text: o.name || "Bez mena", popis: [vek, !vek && `${asi}* ${rok(o.from)}`, !o.living && vnutri(o.to) && `${o.to_estimated ? "asi " : ""}† ${rok(o.to)}`].filter(Boolean).join(", ") };
  });
}
async function ukazDejiny(udalosti, ludia) {
  let u = udalosti[0];
  if (udalosti.length > 1) {
    const poradie = [...udalosti].sort((a, b) => a.od - b.od);
    const v = await vyberMoznost("Udalosti", poradie.map((q) => ({ text: q.nazov, popis: q.kedy })));
    if (v === null) return;
    u = poradie[v];
  }
  const zili = vtedyZili(u, ludia);
  const v = await vyberMoznost(u.nazov, zili, `${u.kedy}. ${zili.length ? `Z tejto osi vtedy ${zili.length === 1 ? "žila" : zili.length < 5 ? "žili" : "žilo"} ${pocetOsob(zili.length)}${u.trva ? ", vek je na začiatku" : ""}:` : "Z tejto osi vtedy nežil nikto."}`);
  if (v !== null) osobaZPrehladu(zili[v].id);
}

if (typeof module !== "undefined") module.exports = { DEJINY, citajDen, dejinna, rozlozDejiny };
