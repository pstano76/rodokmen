"use strict";
// Strom na dotyk. Predkovia: osoba dole, nad ňou rodičia a starí rodičia.
// Potomkovia: osoba hore, vedľa nej partneri, pod nimi deti a vnúčatá.

const BOX = { w: 96, h: 122, medzera: 6, nad: 30, okraj: 8 };
let generacii = null; // koľko generácií nad osobou a pod ňou; prvý raz podľa šírky obrazovky
let smerStromu = "predkovia"; // naposledy zvolený
let stromZiadost = 0;

function otvorStrom(id, smer = smerStromu) {
  vojdi({ stav: "strom", id, smer });
  ukazStrom(id, smer);
}

function zavriStrom() {
  stromZiadost++;
  $("strom").hidden = true;
  $("strom").replaceChildren();
}

/** Rozmiestni predkov: vodorovne podľa počtu ľudí nad nimi, otec vľavo, matka vpravo. */
function rozmiestniPredkov(koren) {
  const boxy = [];
  const ciary = [];
  let vysky = 0;
  const krok = BOX.w + BOX.medzera;
  let dalsiVolny = 0;
  const poloz = (p0, uroven) => {
    vysky = Math.max(vysky, uroven);
    const nad = [p0.otec, p0.matka].filter(Boolean).map((r) => poloz(r, uroven + 1));
    const b = { osoba: p0.osoba, vztah: p0.vztah, dalsi: p0.dalsi, hlavny: uroven === 0, uroven, nad };
    b.stred = nad.length ? (nad[0].stred + nad.at(-1).stred) / 2 : dalsiVolny++ * krok + BOX.w / 2;
    boxy.push(b);
    return b;
  };
  const hlavny = poloz(koren, 0);
  for (const b of boxy) {
    b.x = BOX.okraj + b.stred - BOX.w / 2;
    b.y = BOX.okraj + (vysky - b.uroven) * (BOX.h + BOX.nad);
  }
  for (const b of boxy) for (const r of b.nad) {
    ciary.push(`M${b.x + BOX.w / 2} ${b.y}V${b.y - BOX.nad / 2}H${r.x + BOX.w / 2}V${r.y + BOX.h}`);
  }
  return { boxy, ciary, ramy: [], hlavny, w: dalsiVolny * krok - BOX.medzera + 2 * BOX.okraj, h: (vysky + 1) * (BOX.h + BOX.nad) - BOX.nad + 2 * BOX.okraj };
}

/**
 * Poradie vodorovných čiar zhora nadol tak, aby sa čiary rôznych zväzkov nekrížili.
 * Čiara `a` musí byť vyššie než `b`, keď by inak zvislá časť jednej preťala vodorovnú časť druhej:
 * začiatok `a` leží nad vodorovnou časťou `b`, alebo niektoré dieťa `b` pod vodorovnou časťou `a`.
 */
function zoradCesty(cesty) {
  const v = (x, c) => x >= Math.min(c.xOd, ...c.stredy) - 1 && x <= Math.max(c.xOd, ...c.stredy) + 1;
  const vyssie = (a, b) => v(a.xOd, b) || b.stredy.some((x) => v(x, a));
  const zvysok = [...cesty];
  const von = [];
  while (zvysok.length) {
    // ďalšia je tá, nad ktorou už nič nemusí byť; pri kruhu (nemalo by nastať) prvá v poradí
    const i = Math.max(0, zvysok.findIndex((a) => !zvysok.some((b) => b !== a && vyssie(b, a))));
    von.push(...zvysok.splice(i, 1));
  }
  return von;
}

/** Rozmiestni potomkov. Osoba s partnermi je v spoločnom ráme, čiara k deťom vedie spod druhého rodiča. */
function rozmiestniPotomkov(koren) {
  const RAM = 5, POD = 62, ODSTUP = 12;
  const boxy = [], ciary = [], ramy = [];
  let vysky = 0;
  const vnutro = (n) => (1 + n.partneri.length) * (BOX.w + BOX.medzera) - BOX.medzera;
  // najprv šírky zdola nahor
  const priprav = (p0) => {
    // deti bez zapísaného druhého rodiča prvé: ich čiara vedie spod samotnej osoby, čiže úplne vľavo
    const zvazky = [...p0.zvazky].sort((a, b) => !!a.partner - !!b.partner).map((z) => ({ partner: z.partner, deti: z.deti.map(priprav) }));
    const n = { p0, zvazky, partneri: zvazky.filter((z) => z.partner).map((z) => z.partner) };
    n.ram = n.partneri.length ? RAM : 0;
    n.par = vnutro(n) + 2 * n.ram;
    const deti = zvazky.flatMap((z) => z.deti);
    n.podSebou = deti.reduce((s, d) => s + d.sirka, 0) + ODSTUP * Math.max(0, deti.length - 1);
    n.sirka = Math.max(n.par, n.podSebou);
    return n;
  };
  const poloz = (n, x0, uroven) => {
    vysky = Math.max(vysky, uroven);
    const y = BOX.okraj + RAM + uroven * (BOX.h + POD);
    const xPar = x0 + (n.sirka - n.par) / 2 + n.ram;
    const hlavny = { osoba: n.p0.osoba, vztah: n.p0.vztah, dalsi: n.p0.dalsi, hlavny: uroven === 0, x: xPar, y };
    boxy.push(hlavny);
    if (n.ram) ramy.push({ x: xPar - RAM, y: y - RAM, w: n.par, h: BOX.h + 2 * RAM });
    let x = x0 + (n.sirka - n.podSebou) / 2;
    let poradie = 0;
    const cesty = [];
    for (const z of n.zvazky) {
      let xOd = xPar + BOX.w / 2;
      if (z.partner) {
        const b = { osoba: z.partner, partner: true, x: xPar + ++poradie * (BOX.w + BOX.medzera), y };
        boxy.push(b);
        // pri jedinom zväzku spod stredu dvojice, inak spod partnera, nech je jasné, čie sú deti
        xOd = n.zvazky.length === 1 ? (hlavny.x + b.x + BOX.w) / 2 : b.x + BOX.w / 2;
      }
      const stredy = [];
      for (const d of z.deti) {
        const box = poloz(d, x, uroven + 1);
        stredy.push(box.x + BOX.w / 2);
        x += d.sirka + ODSTUP;
      }
      if (stredy.length) cesty.push({ xOd, stredy });
    }
    const spodok = y + BOX.h + n.ram;
    const miesto = POD - 2 * RAM;
    zoradCesty(cesty).forEach((c, u) => {
      const yc = spodok + (miesto * (u + 1)) / (cesty.length + 1);
      const yDole = y + BOX.h + POD;
      ciary.push(`M${c.xOd} ${spodok}V${yc}M${Math.min(c.xOd, ...c.stredy)} ${yc}H${Math.max(c.xOd, ...c.stredy)}${c.stredy.map((s) => `M${s} ${yc}V${yDole}`).join("")}`);
    });
    return hlavny;
  };
  const n = priprav(koren);
  const hlavny = poloz(n, BOX.okraj, 0);
  return { boxy, ciary, ramy, hlavny, w: n.sirka + 2 * BOX.okraj, h: vysky * (BOX.h + POD) + BOX.h + 2 * RAM + 2 * BOX.okraj };
}

/** Len roky, na celý dátum v strome nie je miesto. */
function rokyStromu(o) {
  const rok = (d) => /\d{3,4}(?!.*\d{3,4})/.exec(d ?? "")?.[0] ?? "";
  const [n, u] = [rok(o.birth), rok(o.death)];
  return n || u ? `${n || "?"} – ${u || (o.living ? "" : "?")}`.trim() : "";
}

const VZTAHY = {
  predkovia: { adopted: "adoptívny", step: "nevlastný", foster: "pestún" },
  potomkovia: { adopted: "adoptované", step: "nevlastné", foster: "v pestúnstve" },
};

function boxOsoby(b, smer, tuk) {
  const o = b.osoba;
  const pismena = [o.given, o.surname].filter(Boolean).map((x) => x[0]).join("").toUpperCase();
  const e = p("button", {
    class: `predok ${{ Male: "muz", Female: "zena" }[o.sex] ?? ""} ${b.hlavny ? "hlavny" : ""} ${b.partner ? "partner" : ""}`,
    "data-id": o.id, "data-hlavny": !!b.hlavny,
    "aria-label": `${b.partner ? "Partner: " : ""}${o.name || "Bez mena"} ${rokyStromu(o)}${b.hlavny ? ", otvoriť kartu" : ""}`,
    style: `left:${b.x}px;top:${b.y}px;width:${BOX.w}px;height:${BOX.h}px`,
  },
    o.portrait ? p("img", { src: obrazok(o.portrait), alt: "", loading: "lazy" }) : p("span", { class: "bez-fotky" }, pismena || "?"),
    p("b", {}, o.name || "Bez mena"),
    p("small", {}, VZTAHY[smer][b.vztah] ?? rokyStromu(o)),
    b.dalsi && p("span", { class: "vyssie", title: smer === "predkovia" ? "Má ďalších predkov" : "Má ďalších potomkov" }, smer === "predkovia" ? "▲" : "▼"));
  // prstom rieši ťuknutie plocha; toto je pre klávesnicu a čítačku obrazovky
  e.addEventListener("click", (u) => { if (u.detail === 0) tuk(e); });
  return e;
}

function svg(znacka, vlastnosti, ...deti) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", znacka);
  for (const [k, v] of Object.entries(vlastnosti)) e.setAttribute(k, v);
  e.append(...deti);
  return e;
}

async function ukazStrom(id, smer) {
  const moja = ++stromZiadost;
  smerStromu = smer;
  generacii ??= innerWidth >= 840 ? { predkovia: 3, potomkovia: 2 } : { predkovia: 2, potomkovia: 2 };
  let koren;
  for (;;) {
    try {
      koren = await invoke(smer, { id, generacii: generacii[smer] });
      break;
    } catch (e) {
      if (moja !== stromZiadost) return;
      // priveľa potomkov: skúsiť menej generácií
      if (generacii[smer] <= 1) return void ohlas(e);
      generacii[smer]--;
    }
  }
  if (moja !== stromZiadost || !strom) return;
  const predkovia = smer === "predkovia";
  const { boxy, ciary, ramy, hlavny, w, h } = (predkovia ? rozmiestniPredkov : rozmiestniPotomkov)(koren);
  const tuk = (e) => {
    const ciel = +e.dataset.id;
    if (e.hasAttribute("data-hlavny")) {
      zavriStrom();
      vojdi({ stav: "osoba", id: ciel });
      ukazOsobu(ciel);
    } else otvorStrom(ciel, smer);
  };
  const kresba = svg("svg", { width: w, height: h },
    ...ramy.map((r) => svg("rect", { class: "ram", x: r.x, y: r.y, width: r.w, height: r.h, rx: 4 })),
    ...ciary.map((d) => svg("path", { d })));
  const obsah = p("div", { class: "predkovia", style: `width:${w}px;height:${h}px` }, kresba, boxy.map((b) => boxOsoby(b, smer, tuk)));
  const plocha = p("div", { class: "platno" }, obsah);
  const n = generacii[smer];
  const pocet = (o) => { generacii[smer] += o; ukazStrom(id, smer); };
  // prepnutie smeru nie je nový krok v histórii, Späť vedie tam, odkiaľ si do stromu prišiel
  const prepni = (novy) => {
    history.replaceState({ ...history.state, smer: novy }, "");
    ukazStrom(id, novy);
  };
  const jeKam = predkovia ? koren.otec || koren.matka : koren.zvazky.length;
  $("strom").replaceChildren(
    p("div", { class: "lista" },
      p("button", { class: "ikona", "aria-label": "Späť", klik: () => history.back() }, ikona("spat")),
      prepinac("Smer stromu", { predkovia: "Predkovia", potomkovia: "Potomkovia" }, smer, prepni),
      p("button", { class: "ikona", "aria-label": "Uložiť strom do PDF", title: "Uložiť strom do PDF", klik: () => exportStromu(id, smer) }, ikona("pdf"))),
    plocha,
    p("div", { class: "spodok" },
      p("span", {}, predkovia
        ? jeKam ? "Ťukni na predka a presunieš sa naňho. Osoba dole otvorí svoju kartu." : "Rodičia nie sú zapísaní. Ťuknutím na osobu otvoríš jej kartu."
        : jeKam ? "Ťukni na kohokoľvek a presunieš sa naňho. Osoba hore otvorí svoju kartu." : "Partneri ani deti nie sú zapísaní. Ťuknutím na osobu otvoríš jej kartu."),
      p("button", { class: "ikona", "aria-label": "Menej generácií", disabled: n <= 1, klik: () => pocet(-1) }, ikona("uber")),
      p("span", {}, tvar(n + 1, "generácia", "generácie", "generácií")),
      p("button", { class: "ikona", "aria-label": "Viac generácií", disabled: n >= 5, klik: () => pocet(1) }, ikona("pridaj"))));
  $("strom").hidden = false;
  plocha2D(plocha, obsah, w, h, {
    // osoba uprostred pri svojom okraji a písmo, ktoré sa dá prečítať; celý strom sa ukáže oddialením
    zaciatok: {
      x: hlavny.x + BOX.w / 2, y: predkovia ? h : 0, hore: !predkovia,
      mierka: Math.min(1.25, Math.max(0.8, Math.min(plocha.clientWidth / w, plocha.clientHeight / h))), najviac: 1.25,
    },
    tuknute: (x, y) => { const e = document.elementsFromPoint(x, y).find((z) => z.classList.contains("predok")); if (e) tuk(e); },
  });
}

if (typeof module !== "undefined") module.exports = { rozmiestniPredkov, rozmiestniPotomkov, BOX };
