"use strict";
// Export: GEDCOM z jadra, PDF karty osoby a stromu kreslené priamo v okne.

const PDF_FARBY = { text: [33, 26, 29], tlmeny: [105, 91, 96], ciara: [216, 207, 208], nit: [163, 29, 51], jemna: [242, 223, 224] };
let pdfPisma = null;

/** Knižnica a písma sa načítajú až pri prvom PDF. */
async function pripravPdf() {
  if (!window.jspdf) {
    await new Promise((ok, zle) => {
      const s = document.createElement("script");
      s.src = "pdf/jspdf.umd.min.js";
      s.onload = ok;
      s.onerror = () => zle("Knižnica na PDF sa nenačítala.");
      document.head.append(s);
    });
  }
  pdfPisma ??= await Promise.all(["data", "data-tucne", "mena"].map(async (n) => {
    const b = new Uint8Array(await (await fetch(`pdf/${n}.ttf`)).arrayBuffer());
    let t = "";
    for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192));
    return [n, btoa(t)];
  }));
}
function novyPdf(volby, nazov) {
  const d = new window.jspdf.jsPDF({ unit: "mm", compress: true, putOnlyUsedFonts: true, ...volby });
  for (const [n, data] of pdfPisma) {
    d.addFileToVFS(`${n}.ttf`, data);
    d.addFont(`${n}.ttf`, n, "normal");
  }
  d.setProperties({ title: nazov, creator: "Rodokmeň" });
  return d;
}
const pismoPdf = (d, meno, velkost, farba = "text") => { d.setFont(meno, "normal"); d.setFontSize(velkost); d.setTextColor(...PDF_FARBY[farba]); };
/** Emotikony a znaky, ktoré písmo nemá, by v PDF ostali ako prázdne štvorčeky. */
const doPdf = (t) => String(t ?? "").normalize("NFC").replace(/[\u00a0\u202f\u2009]/g, " ").replace(/\t/g, "  ").replace(/[^\n\u0020-\u024f\u0400-\u045f\u0490-\u0493\u1e00-\u1eff\u2010-\u2044\u20ac\u2116]/gu, "");

/** Obrázok ako JPG. Pri `vyplnit` orezaný na pomer strán, inak celý. */
async function obrazokPdf(id, sirka, vyska, vyplnit) {
  const i = new Image();
  i.crossOrigin = "anonymous";
  i.src = obrazok(id);
  try { await i.decode(); } catch { return null; }
  const m = (vyplnit ? Math.max : Math.min)(sirka / i.naturalWidth, vyska / i.naturalHeight, ...(vyplnit ? [] : [1]));
  const c = document.createElement("canvas");
  const [w, h] = [i.naturalWidth * m, i.naturalHeight * m];
  c.width = Math.round(vyplnit ? sirka : w);
  c.height = Math.round(vyplnit ? vyska : h);
  const g = c.getContext("2d");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(i, vyplnit ? (sirka - w) / 2 : 0, vyplnit ? (vyska - h) * 0.2 : 0, w, h);
  return { data: c.toDataURL("image/jpeg", 0.85), w: c.width, h: c.height };
}

/** Riadok krížikov, rovnaký motív ako v aplikácii. */
function stehyPdf(d, x, y, sirka) {
  d.setDrawColor(...PDF_FARBY.nit);
  d.setLineWidth(0.3);
  for (let i = 0; i + 1.6 <= sirka; i += 2.2) {
    d.line(x + i, y, x + i + 1.6, y + 1.6);
    d.line(x + i, y + 1.6, x + i + 1.6, y);
  }
}
function patyPdf(d, text) {
  const n = d.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    d.setPage(i);
    const [w, h] = [d.internal.pageSize.getWidth(), d.internal.pageSize.getHeight()];
    pismoPdf(d, "data", 8, "tlmeny");
    d.text(doPdf(text), 16, h - 8);
    if (n > 1) d.text(`${i} / ${n}`, w - 16, h - 8, { align: "right" });
  }
}
const dnesText = () => new Date().toLocaleDateString("sk");

// ── karta osoby ────────────────────────────────────────────────────────────
async function kartaPdf(k, { skry, fotky }) {
  await pripravPdf();
  const o = k.person;
  const tajna = (x) => skry && x?.living;
  const hlavne = k.names.find((m) => m.kind === "Primary") ?? k.names[0];
  const meno = (hlavne && celeMeno(hlavne)) || o.name || "Bez mena";
  const d = novyPdf({ format: "a4" }, meno);
  const L = 16, SIRKA = 178, DOLE = 279;
  let y = 16;
  const miesto = (h) => { if (y + h > DOLE) { d.addPage(); y = 18; } };
  const riadky = (t, sirka) => d.splitTextToSize(doPdf(t), sirka);
  const nadpis = (t, spolu = 36) => {
    miesto(spolu);
    y += 6;
    stehyPdf(d, L, y, SIRKA);
    y += 9;
    pismoPdf(d, "mena", 15);
    d.text(doPdf(t), L, y);
    y += 3;
  };
  const udajPdf = (nazov, hodnota) => {
    pismoPdf(d, "data", 11);
    const text = riadky(hodnota, SIRKA - 46);
    pismoPdf(d, "data", 10, "tlmeny");
    const popis = riadky(nazov, 42);
    miesto(Math.min(3, text.length) * 5 + 2);
    y += 5;
    d.text(popis, L, y);
    text.forEach((r, i) => {
      if (i) { miesto(5); y += 5; }
      pismoPdf(d, "data", 11);
      d.text(r, L + 46, y);
    });
    y = Math.max(y, y + (popis.length - text.length) * 4.4) + 1;
  };
  const clovek = (x, vztah) => {
    miesto(8);
    y += 6;
    d.setFillColor(...(x.sex === "Female" ? PDF_FARBY.nit : x.sex === "Male" ? PDF_FARBY.text : PDF_FARBY.tlmeny));
    // muž štvorec, žena kosoštvorec: rozoznať ich treba aj na čiernobielej tlačiarni
    if (x.sex === "Female") d.lines([[1.4, 1.4], [-1.4, 1.4], [-1.4, -1.4]], L + 1.6, y - 2.7, [1, 1], "F", true);
    else d.rect(L + 0.5, y - 2.4, 2.2, 2.2, "F");
    pismoPdf(d, "mena", 11.5);
    const m = doPdf(x.name || "Bez mena");
    d.text(m, L + 5, y);
    const sirka = d.getTextWidth(m);
    pismoPdf(d, "data", 10, "tlmeny");
    const zvysok = doPdf([vztah, !tajna(x) && roky(x)].filter(Boolean).join(", "));
    if (sirka + d.getTextWidth(zvysok) > SIRKA - 10) { miesto(6); y += 4.6; d.text(zvysok, L + 5, y); } else d.text(zvysok, L + 8 + sirka, y);
  };
  const ludia = (nazov, zoznam, on, ona) => {
    if (!zoznam.length) return;
    miesto(14);
    y += 6;
    pismoPdf(d, "data-tucne", 10, "tlmeny");
    d.text(doPdf(nazov), L, y);
    zoznam.forEach((x) => clovek(x, podlaPohlavia(x, on, ona)));
  };
  const udalostPdf = (u) => { const [n, h] = udalostText(u); udajPdf(n, h); };

  // hlavička
  const portret = o.portrait && !tajna(o) && await obrazokPdf(o.portrait, 450, 600, true);
  const xMena = portret ? L + 36 : L;
  if (portret) d.addImage(portret.data, "JPEG", L, y, 30, 40);
  const vrch = y;
  y += 8;
  pismoPdf(d, "mena", 23);
  for (const r of riadky(meno, SIRKA - (xMena - L))) { d.text(r, xMena, y); y += 9; }
  pismoPdf(d, "data", 12, "tlmeny");
  if (!tajna(o)) for (const r of [roky(o), k.groups.join(", ")].filter(Boolean)) { d.text(riadky(r, SIRKA - (xMena - L)), xMena, y); y += 6; }
  else { d.text("Údaje žijúcej osoby sú skryté.", xMena, y); y += 6; }
  y = Math.max(y, portret ? vrch + 41 : y);

  for (const r of k.parents) {
    if (r.father || r.mother) {
      nadpis(POPISY.relations[r.relation] || "Rodičia");
      if (r.father) clovek(r.father, `otec${vztahRodica(r.father_relation)}`);
      if (r.mother) clovek(r.mother, `matka${vztahRodica(r.mother_relation)}`);
    }
    if (r.siblings.length + r.paternal_half_siblings.length + r.maternal_half_siblings.length) {
      nadpis("Súrodenci");
      r.siblings.forEach((x) => clovek(x, podlaPohlavia(x, "brat", "sestra")));
      ludia("Nevlastní po otcovi", r.paternal_half_siblings, "brat", "sestra");
      ludia("Nevlastní po matke", r.maternal_half_siblings, "brat", "sestra");
    }
  }
  for (const z of k.unions) {
    nadpis(POPISY.unions[z.kind] ?? "Partneri");
    if (z.partner) clovek(z.partner, "");
    if (!tajna(o) && !tajna(z.partner)) z.events.forEach(udalostPdf);
    ludia("Deti", z.children, "syn", "dcéra");
  }
  if (!tajna(o)) {
    const mena = k.names.filter((m) => m !== hlavne && celeMeno(m));
    if (mena.length + k.events.length) {
      nadpis("Život");
      mena.forEach((m) => udajPdf(NAZVY_MIEN[m.kind] ?? "Ďalšie meno", celeMeno(m)));
      k.events.forEach(udalostPdf);
    }
    if (k.attributes.length) {
      nadpis("Ďalšie údaje");
      k.attributes.forEach((a) => udajPdf(nazovUdaja(a), a.value));
    }
    if (k.notes.length) {
      nadpis("Poznámky");
      for (const n of k.notes) {
        y += 2;
        pismoPdf(d, "data", 11);
        for (const r of riadky(n.kind === "registry" ? `Matriky: ${n.text}` : n.text, SIRKA)) { miesto(5); y += 5; pismoPdf(d, "data", 11); if (r) d.text(r, L, y); }
        y += 2;
      }
    }
    const obrazky = fotky ? k.media.filter(jeObrazok) : [];
    if (obrazky.length) nadpis("Fotky", 105); // nadpis nesmie ostať sám na konci strany
    for (let i = 0; i < obrazky.length; i += 2) {
      const dvojica = (await Promise.all(obrazky.slice(i, i + 2).map(async (m) => ({ m, o: await obrazokPdf(m.id, 1100, 900) })))).filter((x) => x.o);
      const rozmery = dvojica.map(({ o: q }) => { const s = Math.min(86 / q.w, 72 / q.h); return [q.w * s, q.h * s]; });
      const vyska = Math.max(0, ...rozmery.map((r) => r[1])) + 11;
      if (!dvojica.length) continue;
      miesto(vyska);
      y += 3;
      dvojica.forEach(({ m, o: q }, j) => {
        const x = L + j * 92;
        d.addImage(q.data, "JPEG", x, y, ...rozmery[j]);
        pismoPdf(d, "data", 9, "tlmeny");
        d.text(riadky([m.title, m.year].filter(Boolean).join(", "), 86).slice(0, 1), x, y + rozmery[j][1] + 4.5);
      });
      y += vyska - 3;
    }
  }
  patyPdf(d, `${strom.nazov}, ${dnesText()}`);
  return d;
}

// ── strom ──────────────────────────────────────────────────────────────────
const PAPIER = { a4: [210, 297], a3: [297, 420] };
const MM_NA_PX = 25.4 / 96;
/** Ako strom sadne na papier: rozmer strany, mierka a výška písma mien v bodoch. */
function sadzbaStromu(r, papier) {
  const OKRAJ = 10, HORE = 14, DOLE = 8;
  const vypocet = (W, H) => ({ W, H, m: Math.min((W - 2 * OKRAJ) / r.w, (H - 2 * OKRAJ - HORE - DOLE) / r.h, MM_NA_PX * 1.6) });
  let s;
  if (papier === "volny") {
    // najmenšia strana, na ktorej majú mená 8 bodov; PDF dovolí stranu najviac 5 080 mm
    const m = Math.min(MM_NA_PX, 5000 / Math.max(r.w, r.h));
    s = { W: Math.max(100, r.w * m + 2 * OKRAJ), H: r.h * m + 2 * OKRAJ + HORE + DOLE, m };
  } else {
    const [a, b] = PAPIER[papier];
    s = [vypocet(a, b), vypocet(b, a)].sort((x, z) => z.m - x.m)[0];
  }
  return { ...s, OKRAJ, HORE, pismo: (11 * s.m) / 0.3528 };
}

async function stromPdf(koren, smer, { skry, papier }) {
  await pripravPdf();
  const r = (smer === "predkovia" ? rozmiestniPredkov : rozmiestniPotomkov)(koren);
  const s = sadzbaStromu(r, papier);
  const nazov = `${smer === "predkovia" ? "Predkovia" : "Potomkovia"}: ${koren.osoba.name || "Bez mena"}`;
  const d = novyPdf({ format: [s.W, s.H], orientation: s.W > s.H ? "landscape" : "portrait" }, nazov);
  pismoPdf(d, "mena", 16);
  d.text(doPdf(nazov), s.OKRAJ, s.OKRAJ + 6, { maxWidth: s.W - 2 * s.OKRAJ });
  stehyPdf(d, s.OKRAJ, s.OKRAJ + 9, s.W - 2 * s.OKRAJ);
  const X = (x) => (s.W - r.w * s.m) / 2 + x * s.m;
  const Y = (y) => s.OKRAJ + s.HORE + y * s.m;
  const pt = (px) => (px * s.m) / 0.3528;
  const { w, h } = BOX;
  d.setDrawColor(...PDF_FARBY.ciara);
  d.setFillColor(...PDF_FARBY.jemna);
  d.setLineWidth(s.m);
  for (const q of r.ramy) d.rect(X(q.x), Y(q.y), q.w * s.m, q.h * s.m, "FD");
  d.setDrawColor(...PDF_FARBY.tlmeny);
  d.setLineWidth(1.5 * s.m);
  for (const c of r.ciary) {
    let x = 0, y = 0;
    for (const [, prikaz, a, b] of c.matchAll(/([MVH])(-?[\d.]+)(?: (-?[\d.]+))?/g)) {
      const [nx, ny] = prikaz === "M" ? [+a, +b] : prikaz === "V" ? [x, +a] : [+a, y];
      if (prikaz !== "M") d.line(X(x), Y(y), X(nx), Y(ny));
      [x, y] = [nx, ny];
    }
  }
  for (const b of r.boxy) {
    const o = b.osoba;
    const tajna = skry && o.living;
    const farba = { Male: PDF_FARBY.text, Female: PDF_FARBY.nit }[o.sex] ?? PDF_FARBY.tlmeny;
    d.setFillColor(255, 255, 255);
    d.setDrawColor(...farba);
    d.setLineWidth((b.hlavny ? 3 : 1.2) * s.m);
    d.rect(X(b.x), Y(b.y), w * s.m, h * s.m, "FD");
    const stred = X(b.x + w / 2);
    const foto = o.portrait && !tajna && await obrazokPdf(o.portrait, 210, 260, true);
    if (foto) d.addImage(foto.data, "JPEG", X(b.x + (w - 50) / 2), Y(b.y + 6), 50 * s.m, 62 * s.m);
    else {
      d.setFillColor(...PDF_FARBY.jemna);
      d.rect(X(b.x + (w - 50) / 2), Y(b.y + 6), 50 * s.m, 62 * s.m, "F");
      pismoPdf(d, "mena", pt(20), "tlmeny");
      d.text(doPdf([o.given, o.surname].filter(Boolean).map((x) => x[0]).join("").toUpperCase()) || "?", stred, Y(b.y + 44), { align: "center" });
    }
    pismoPdf(d, "mena", pt(11));
    const m = d.splitTextToSize(doPdf(o.name || "Bez mena"), (w - 6) * s.m);
    if (m.length > 2) m.splice(1, Infinity, `${m[1].slice(0, 12)}…`);
    m.forEach((t, i) => d.text(t, stred, Y(b.y + 80 + i * 12), { align: "center" }));
    pismoPdf(d, "data", pt(10.5), "tlmeny");
    const vztah = VZTAHY[smer][b.vztah];
    d.text(doPdf(vztah ?? (tajna ? "" : rokyStromu(o))), stred, Y(b.y + 106), { align: "center" });
    if (b.dalsi) d.text("ďalší…", stred, Y(b.y + 117), { align: "center" });
  }
  pismoPdf(d, "data", 8, "tlmeny");
  d.text(doPdf(`${strom.nazov}, ${dnesText()}`), s.OKRAJ, s.H - 6);
  return d;
}

// ── voľby a uloženie ───────────────────────────────────────────────────────
/** Okno s voľbami exportu. Vráti voľby, alebo `null`. `povedz` dopĺňa vysvetlenie podľa volieb. */
function volbyExportu(nadpis, volby, prvky, povedz) {
  const d = $("okno");
  const info = p("p", { class: "tlmeny", role: "status" });
  const obnov = () => { info.textContent = povedz(volby); };
  const zaskrtni = (kluc, text) => {
    const e = p("input", { type: "checkbox", checked: volby[kluc] });
    e.addEventListener("change", () => { volby[kluc] = e.checked; obnov(); });
    return p("label", { class: "zaskrtnutie" }, e, p("span", {}, text));
  };
  let vysledok = null;
  const form = p("form", { method: "dialog" }, p("h2", {}, nadpis), prvky(zaskrtni, obnov), info,
    p("div", { class: "volby" }, p("button", { type: "button", class: "tlacidlo", klik: () => d.close() }, "Zrušiť"), p("button", { class: "tlacidlo hlavne" }, "Uložiť")));
  form.addEventListener("submit", () => { vysledok = volby; });
  d.replaceChildren(form);
  obnov();
  d.showModal();
  return new Promise((ok) => d.addEventListener("close", () => ok(vysledok), { once: true }));
}
const SKRYT = "Skryť údaje žijúcich osôb";

async function ulozPdf(vytvor, nazov) {
  try {
    praca("Vytváram PDF…");
    const d = await vytvor();
    const data = d.output("datauristring").split(",")[1];
    const ano = await invoke("uloz_pdf", { nazov, data });
    praca();
    if (ano) ozvena("PDF je uložené", false);
  } catch (e) {
    praca();
    await ohlas(typeof e === "string" || e?.text ? e : `PDF sa nepodarilo vytvoriť. ${e?.message ?? ""}`);
  }
}

async function exportGedcom() {
  const v = await volbyExportu("Export do GEDCOM", { skry: true, fotky: false },
    (zaskrtni) => [zaskrtni("skry", SKRYT), zaskrtni("fotky", "Pribaliť fotky")],
    (x) => [x.skry ? "Pri žijúcich ostane len meno, pohlavie a príbuzní." : "Súbor bude obsahovať aj údaje žijúcich osôb.",
      x.fotky ? "Vznikne ZIP, v ňom súbor .ged a priečinok s fotkami." : "Vznikne súbor .ged, ktorý otvoria iné rodokmeňové programy.",
      x.skry && "Texty poznámok a fotky zomrelých môžu žijúcich spomínať, tie sa neskrývajú."].filter(Boolean).join(" "));
  if (!v) return;
  try {
    praca("Vytváram GEDCOM…");
    const g = await invoke("uloz_gedcom", { fotky: v.fotky, skry: v.skry });
    praca();
    if (g) ozvena(`GEDCOM je uložený: ${pocetOsob(g.osob)}, ${tvar(g.rodin, "rodina", "rodiny", "rodín")}${v.fotky ? `, ${tvar(g.fotiek, "fotka", "fotky", "fotiek")}` : ""}`, false);
  } catch (e) {
    praca();
    await ohlas(e);
  }
}

async function exportKarty(k) {
  const o = k.person;
  const v = await volbyExportu(`PDF: ${o.name || "Bez mena"}`, { skry: true, fotky: false },
    (zaskrtni) => [zaskrtni("skry", SKRYT), k.media.some(jeObrazok) && zaskrtni("fotky", "Pridať fotky")],
    (x) => x.skry ? (o.living ? "Táto osoba žije, v PDF bude len jej meno a príbuzní." : "Pri žijúcich príbuzných bude len meno. Text poznámok a fotky sa neskrývajú.") : "PDF bude obsahovať aj údaje žijúcich osôb.");
  if (v) await ulozPdf(() => kartaPdf(k, v), `${o.name || "Bez mena"} - karta`);
}

async function exportStromu(id, smer) {
  let koren;
  try { koren = await invoke(smer, { id, generacii: generacii[smer] }); } catch (e) { return void ohlas(e); }
  const r = (smer === "predkovia" ? rozmiestniPredkov : rozmiestniPotomkov)(koren);
  const cm = (mm) => `${Math.round(mm / 10)} cm`;
  // najmenší papier, na ktorom sa mená ešte dajú čítať
  const papier = ["a4", "a3"].find((x) => sadzbaStromu(r, x).pismo >= 5) ?? "volny";
  const v = await volbyExportu("Strom do PDF", { skry: true, papier },
    (zaskrtni, obnov) => [
      prepinac("Papier", { a4: "A4", a3: "A3", volny: "Veľký list" }, papier, (x) => { v0.papier = x; obnov(); }),
      zaskrtni("skry", SKRYT)],
    (x) => {
      v0 = x;
      const s = sadzbaStromu(r, x.papier);
      return `${tvar(new Set(r.boxy.map((b) => b.osoba.id)).size, "osoba", "osoby", "osôb")}, list ${cm(s.W)} × ${cm(s.H)}. ${s.pismo < 5 ? "Mená budú veľmi drobné, zvoľ väčší papier alebo menej generácií." : "Mená sa budú dať dobre čítať."}`;
    });
  if (v) await ulozPdf(() => stromPdf(koren, smer, v), `${koren.osoba.name || "Bez mena"} - ${smer}`);
}
let v0; // voľby otvoreného okna stromu

async function ponukaExportu() {
  const k = kartaOsoby?.person.id === otvorena ? kartaOsoby : null;
  const moznosti = [
    k && [{ ikona: "osoba", text: "Karta osoby do PDF", popis: k.person.name }, () => exportKarty(k)],
    k && [{ ikona: "strom", text: "Strom do PDF", popis: "Otvorí strom, smer a generácie si nastavíš tam" }, () => otvorStrom(k.person.id)],
    [{ ikona: "uloz", text: "Celý rodokmeň do GEDCOM", popis: "Pre iné rodokmeňové programy" }, exportGedcom],
  ].filter(Boolean);
  const v = await vyberMoznost("Export", moznosti.map(([m]) => m));
  if (v !== null) await moznosti[v][1]();
}
