"use strict";
// Strom predkov na dotyk: osoba dole, nad ňou rodičia, nad nimi starí rodičia …

const BOX = { w: 96, h: 122, medzera: 6, nad: 30, okraj: 8 };
let generacii = null; // koľko generácií nad osobou; prvý raz podľa šírky obrazovky
let stromZiadost = 0;

function otvorStrom(id) {
  vojdi({ stav: "strom", id });
  ukazStrom(id);
}

function zavriStrom() {
  stromZiadost++;
  $("strom").hidden = true;
  $("strom").replaceChildren();
}

/** Rozmiestni predkov: vodorovne podľa počtu ľudí nad nimi, otec vľavo, matka vpravo. */
function rozmiestni(koren) {
  const boxy = [];
  let vysky = 0;
  const krok = BOX.w + BOX.medzera;
  let dalsiVolny = 0;
  const poloz = (p0, uroven) => {
    vysky = Math.max(vysky, uroven);
    const nad = [p0.otec, p0.matka].filter(Boolean).map((r) => poloz(r, uroven + 1));
    const b = { predok: p0, uroven, nad };
    b.stred = nad.length ? (nad[0].stred + nad.at(-1).stred) / 2 : dalsiVolny++ * krok + BOX.w / 2;
    boxy.push(b);
    return b;
  };
  const hlavny = poloz(koren, 0);
  for (const b of boxy) {
    b.x = BOX.okraj + b.stred - BOX.w / 2;
    b.y = BOX.okraj + (vysky - b.uroven) * (BOX.h + BOX.nad);
  }
  return { boxy, hlavny, w: dalsiVolny * krok - BOX.medzera + 2 * BOX.okraj, h: (vysky + 1) * (BOX.h + BOX.nad) - BOX.nad + 2 * BOX.okraj };
}

/** Len roky, na celý dátum v strome nie je miesto. */
function rokyStromu(o) {
  const rok = (d) => /\d{3,4}(?!.*\d{3,4})/.exec(d ?? "")?.[0] ?? "";
  const [n, u] = [rok(o.birth), rok(o.death)];
  return n || u ? `${n || "?"} – ${u || (o.living ? "" : "?")}`.trim() : "";
}

function boxPredka(b, id, tuk) {
  const o = b.predok.osoba;
  const pismena = [o.given, o.surname].filter(Boolean).map((x) => x[0]).join("").toUpperCase();
  const e = p("button", {
    class: `predok ${{ Male: "muz", Female: "zena" }[o.sex] ?? ""} ${o.id === id && b.uroven === 0 ? "hlavny" : ""}`,
    "data-id": o.id, "data-hlavny": b.uroven === 0,
    "aria-label": `${o.name || "Bez mena"} ${rokyStromu(o)}${b.uroven ? "" : ", otvoriť kartu"}`,
    style: `left:${b.x}px;top:${b.y}px;width:${BOX.w}px;height:${BOX.h}px`,
  },
    o.portrait ? p("img", { src: obrazok(o.portrait), alt: "" }) : p("span", { class: "bez-fotky" }, pismena || "?"),
    p("b", {}, o.name || "Bez mena"),
    p("small", {}, { adopted: "adoptívny", step: "nevlastný", foster: "pestún" }[b.predok.vztah] ?? rokyStromu(o)),
    b.predok.dalsi && p("span", { class: "vyssie", title: "Má ďalších predkov" }, "▲"));
  // prstom rieši ťuknutie plocha; toto je pre klávesnicu a čítačku obrazovky
  e.addEventListener("click", (u) => { if (u.detail === 0) tuk(e); });
  return e;
}

async function ukazStrom(id) {
  const moja = ++stromZiadost;
  generacii ??= innerWidth >= 840 ? 3 : 2;
  let koren;
  try {
    koren = await invoke("predkovia", { id, generacii });
  } catch (e) {
    return void ohlas(e);
  }
  if (moja !== stromZiadost || !strom) return;
  const { boxy, hlavny, w, h } = rozmiestni(koren);
  const tuk = (e) => {
    const ciel = +e.dataset.id;
    if (e.hasAttribute("data-hlavny")) {
      zavriStrom();
      vojdi({ stav: "osoba", id: ciel });
      ukazOsobu(ciel);
    } else otvorStrom(ciel);
  };
  const ciary = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  ciary.setAttribute("width", w);
  ciary.setAttribute("height", h);
  for (const b of boxy) for (const r of b.nad) {
    const c = document.createElementNS("http://www.w3.org/2000/svg", "path");
    const [x1, x2, y] = [b.x + BOX.w / 2, r.x + BOX.w / 2, b.y - BOX.nad / 2];
    c.setAttribute("d", `M${x1} ${b.y}V${y}H${x2}V${r.y + BOX.h}`);
    ciary.append(c);
  }
  const obsah = p("div", { class: "predkovia", style: `width:${w}px;height:${h}px` }, ciary, boxy.map((b) => boxPredka(b, id, tuk)));
  const plocha = p("div", { class: "platno" }, obsah);
  const pocet = (o) => { generacii += o; ukazStrom(id); };
  $("strom").replaceChildren(
    p("div", { class: "lista" },
      p("button", { class: "ikona", "aria-label": "Späť", klik: () => history.back() }, "←"),
      p("h1", {}, `Predkovia: ${koren.osoba.name || "bez mena"}`)),
    plocha,
    p("div", { class: "spodok" },
      p("span", {}, koren.otec || koren.matka ? "Ťukni na predka a presunieš sa naňho. Osoba dole otvorí svoju kartu." : "Rodičia nie sú zapísaní. Ťuknutím na osobu otvoríš jej kartu."),
      p("button", { class: "ikona", "aria-label": "Menej generácií", disabled: generacii <= 1, klik: () => pocet(-1) }, "−"),
      p("span", {}, tvar(generacii + 1, "generácia", "generácie", "generácií")),
      p("button", { class: "ikona", "aria-label": "Viac generácií", disabled: generacii >= 5, klik: () => pocet(1) }, "+")));
  $("strom").hidden = false;
  plocha2D(plocha, obsah, w, h, {
    // osoba dole uprostred a písmo, ktoré sa dá prečítať; celý strom sa ukáže oddialením
    zaciatok: { x: hlavny.x + BOX.w / 2, y: h, mierka: Math.min(1.25, Math.max(0.8, Math.min(plocha.clientWidth / w, plocha.clientHeight / h))), najviac: 1.25 },
    tuknute: (x, y) => { const e = document.elementsFromPoint(x, y).find((z) => z.classList.contains("predok")); if (e) tuk(e); },
  });
}
