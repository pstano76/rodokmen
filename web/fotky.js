"use strict";
// Fotky a dokumenty osoby: mriežka na karte, prehliadač, pridávanie a výrez na portrét.

const NAJVIAC_BODOV = 2500; // dlhšia strana uloženej fotky
const NAJVIAC_NARAZ = 10;

let fotkaOtvorena = false;

const jeObrazok = (m) => m.has_data && /^(jpe?g|png|gif|bmp|webp)$/i.test(m.file_type);

function oddielFotiek(k) {
  if (!k.media.length && k.locked) return null;
  // vstupy musia vzniknúť v stránke; Android podľa `capture` otvorí fotoaparát
  const vstup = (moznosti) => {
    const v = p("input", { type: "file", accept: "image/*", hidden: true, ...moznosti });
    v.addEventListener("change", () => { const f = [...v.files]; v.value = ""; if (f.length) pridajFotky(k, f); });
    return v;
  };
  const galeria = vstup({ multiple: true });
  const fotoaparat = vstup({ capture: "environment" });
  const pridaj = async () => {
    const v = await vyberMoznost("Pridať fotku", [{ ikona: "galeria", text: "Z galérie" }, { ikona: "foto", text: "Odfotiť" }]);
    if (v !== null) [galeria, fotoaparat][v].click();
  };
  return p("section", { class: "oddiel fotky", "data-skok": "Fotky" }, p("h2", {}, "Fotky a dokumenty", priNadpise(k, ["pridaj", "Pridať fotku", pridaj])),
    galeria, fotoaparat,
    k.media.length > 0 && p("div", { class: "mriezka" }, k.media.map((m, i) =>
      p("button", { "aria-label": m.title || "Fotka", klik: () => otvorFotku(k, i) },
        jeObrazok(m) ? p("img", { src: obrazok(m.id), alt: "", loading: "lazy" }) : m.title || "Súbor"))));
}

// ── pridávanie ─────────────────────────────────────────────────────────────
function nacitajObrazok(src) {
  return new Promise((ok, zle) => {
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => ok(i);
    i.onerror = () => zle({ text: "Obrázok sa nedá prečítať. Podporované sú JPG, PNG a WebP." });
    i.src = src;
  });
}

const naBase64 = (blob) => new Promise((ok, zle) => {
  const c = new FileReader();
  c.onload = () => ok(c.result.slice(c.result.indexOf(",") + 1));
  c.onerror = () => zle({ text: "Fotku sa nepodarilo prečítať." });
  c.readAsDataURL(blob);
});

/** JPG z platna. Pamäť platna sa hneď uvoľní, pri viacerých veľkých fotkách by nestačila. */
function naJpg(platno, kvalita) {
  return new Promise((ok, zle) => platno.toBlob((b) => {
    platno.width = platno.height = 0;
    if (b) ok(b);
    else zle({ text: "Fotku sa nepodarilo spracovať." });
  }, "image/jpeg", kvalita));
}

/** Zmenší fotku na najviac NAJVIAC_BODOV. Menšie JPG a PNG ostanú bajt po bajte, ako boli. */
async function pripravFotku(subor) {
  const url = URL.createObjectURL(subor);
  try {
    const i = await nacitajObrazok(url);
    const [w, h] = [i.naturalWidth, i.naturalHeight];
    const mierka = Math.min(1, NAJVIAC_BODOV / Math.max(w, h));
    if (mierka === 1 && /^image\/(jpeg|png)$/.test(subor.type)) return subor;
    const platno = document.createElement("canvas");
    platno.width = Math.round(w * mierka);
    platno.height = Math.round(h * mierka);
    const c = platno.getContext("2d");
    c.fillStyle = "#fff"; // priehľadné miesta by v JPG sčerneli
    c.fillRect(0, 0, platno.width, platno.height);
    c.imageSmoothingQuality = "high";
    c.drawImage(i, 0, 0, platno.width, platno.height); // aj s otočením zo snímky
    return await naJpg(platno, 0.88);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function pridajFotky(k, subory) {
  if (subory.length > NAJVIAC_NARAZ) {
    await okno({ nadpis: "Priveľa fotiek naraz", text: `Vyber najviac ${NAJVIAC_NARAZ} fotiek, ostatné pridaj potom.` });
    return;
  }
  const fotky = [];
  const nahlady = [];
  try {
    for (const [i, s] of subory.entries()) {
      praca(subory.length > 1 ? `Pripravujem fotku ${i + 1} z ${subory.length}…` : "Pripravujem fotku…");
      const blob = await pripravFotku(s);
      fotky.push({ blob, druh: "photo", nazov: "", rok: "" });
      nahlady.push(URL.createObjectURL(blob));
    }
  } catch (e) {
    praca();
    nahlady.forEach((n) => URL.revokeObjectURL(n));
    return void ohlas(e);
  }
  praca();
  await otvorFormular(subory.length > 1 ? `Pridať fotky: ${subory.length}` : "Pridať fotku",
    fotky.map((f, i) => skupinaPoli(fotky.length > 1 ? `Fotka ${i + 1}` : k.person.name || "Fotka",
      p("img", { class: "nahlad", src: nahlady[i], alt: "Náhľad" }),
      prepinac(`Druh ${i + 1}`, { photo: "Fotka", document: "Dokument" }, f.druh, (v) => { f.druh = v; }),
      pole("Popis", "", (v) => { f.nazov = v; }, { placeholder: "napr. Svadba, rodný list" }),
      pole("Rok", "", (v) => { f.rok = v; }, { inputmode: "numeric" }))),
    async () => {
      praca("Ukladám…");
      try {
        const data = [];
        for (const f of fotky) data.push({ druh: f.druh, nazov: f.nazov, rok: f.rok, data: await naBase64(f.blob) });
        const z = await invoke("pridaj_fotky", { osoba: k.person.id, fotky: data });
        nahlady.forEach((n) => URL.revokeObjectURL(n));
        return z;
      } finally {
        praca();
      }
    }, k.person.id);
  formular.zmeneny = true; // vybraté fotky sú tiež rozpísaná práca
}

// ── plocha: posun, priblíženie dvoma prstami a dvojťuknutím ────────────────
/** Fotka v ploche. */
const plochaFotky = (plocha, img, volby) => plocha2D(plocha, img, img.naturalWidth, img.naturalHeight, volby);

/**
 * Posúvateľný obsah `prvok` s rozmermi `sirka` × `vyska`.
 * `ramik`: obsah musí vždy vyplniť rámik (výrez), inak sa vmestí do plochy.
 * `tuknute(x, y)`: ťuknutie; dvojťuknutie potom nepribližuje.
 * `zaciatok`: `{ x, y, mierka }`, bod obsahu, ktorý má byť na začiatku dole uprostred (`hore`: horný okraj obsahu hore), a najmenšia čitateľná mierka.
 */
function plocha2D(plocha, prvok, sirka, vyska, { ramik = null, potiahnute = null, tuknute = null, zaciatok: vychodzi = null } = {}) {
  const prsty = new Map();
  let s = 1, x = 0, y = 0, zaklad = 1, start = null, tuk = 0;
  const oblast = () => ramik ? ramik() : { x: 0, y: 0, w: plocha.clientWidth, h: plocha.clientHeight };
  const kresli = () => {
    const o = oblast();
    const [w, h] = [sirka * s, vyska * s];
    const drz = (p0, velkost, od, miesto) => velkost <= miesto + 0.5 ? od + (miesto - velkost) / 2 : Math.min(od, Math.max(od + miesto - velkost, p0));
    x = drz(x, w, o.x, o.w);
    y = drz(y, h, o.y, o.h);
    prvok.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
  };
  const odznova = () => {
    const o = oblast();
    const pomery = [o.w / sirka, o.h / vyska];
    s = zaklad = ramik ? Math.max(...pomery) : Math.min(...pomery);
    x = o.x + (o.w - sirka * s) / 2;
    y = o.y + (o.h - vyska * s) / 2;
    if (vychodzi) {
      zaklad = Math.min(zaklad, vychodzi.najviac);
      s = Math.max(zaklad, vychodzi.mierka);
      x = o.x + o.w / 2 - vychodzi.x * s;
      y = vychodzi.hore ? o.y : o.y + o.h - vychodzi.y * s;
    }
    kresli();
  };
  const priblizNa = (nove, px, py) => {
    nove = Math.min(Math.max(nove, zaklad), Math.max(zaklad * 8, 3));
    x = px - (px - x) * (nove / s);
    y = py - (py - y) * (nove / s);
    s = nove;
    kresli();
  };
  const miesto = (e) => { const r = plocha.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const stred = () => { const v = [...prsty.values()]; return v.length < 2 ? { ...v[0], d: 0 } : { x: (v[0].x + v[1].x) / 2, y: (v[0].y + v[1].y) / 2, d: Math.hypot(v[0].x - v[1].x, v[0].y - v[1].y) }; };
  const zacni = () => { start = prsty.size ? { ...stred(), s, x0: x, y0: y } : null; };
  let zaciatok = null;
  plocha.addEventListener("pointerdown", (e) => {
    plocha.setPointerCapture(e.pointerId);
    prsty.set(e.pointerId, miesto(e));
    zaciatok = prsty.size === 1 ? { ...miesto(e), cas: e.timeStamp } : null;
    zacni();
  });
  plocha.addEventListener("pointermove", (e) => {
    if (!prsty.has(e.pointerId)) return;
    prsty.set(e.pointerId, miesto(e));
    const t = stred();
    if (start.d && t.d) {
      const nove = Math.min(Math.max(start.s * t.d / start.d, zaklad), Math.max(zaklad * 8, 3));
      x = t.x - (start.x - start.x0) * (nove / start.s);
      y = t.y - (start.y - start.y0) * (nove / start.s);
      s = nove;
    } else {
      x = start.x0 + t.x - start.x;
      y = start.y0 + t.y - start.y;
    }
    kresli();
  });
  const koniec = (e) => {
    if (!prsty.delete(e.pointerId)) return;
    const m = miesto(e);
    if (zaciatok && !prsty.size && e.type === "pointerup") {
      const [dx, dy] = [m.x - zaciatok.x, m.y - zaciatok.y];
      if (Math.hypot(dx, dy) < 10 && e.timeStamp - zaciatok.cas < (tuknute ? 600 : 300)) {
        if (tuknute) tuknute(e.clientX, e.clientY);
        else if (e.timeStamp - tuk < 350) {
          priblizNa(s > zaklad * 1.05 ? zaklad : Math.max(zaklad * 2.5, 1), m.x, m.y);
          tuk = 0;
        } else tuk = e.timeStamp;
      } else if (potiahnute && s <= zaklad * 1.02 && Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) potiahnute(dx < 0 ? 1 : -1);
    }
    zacni();
  };
  plocha.addEventListener("pointerup", koniec);
  plocha.addEventListener("pointercancel", koniec);
  plocha.addEventListener("wheel", (e) => { e.preventDefault(); const m = miesto(e); priblizNa(s * (e.deltaY < 0 ? 1.2 : 1 / 1.2), m.x, m.y); }, { passive: false });
  new ResizeObserver(() => { if (prvok.isConnected) odznova(); }).observe(plocha);
  odznova();
  return { /** Časť fotky v rámiku, v bodoch fotky. */ vyrez: () => { const o = oblast(); return { x: (o.x - x) / s, y: (o.y - y) / s, w: o.w / s, h: o.h / s }; } };
}

// ── prehliadač ─────────────────────────────────────────────────────────────
function zavriFotku() {
  fotkaOtvorena = false;
  $("prehliadac").hidden = true;
  $("prehliadac").replaceChildren();
}

function otvorFotku(k, i) {
  fotkaOtvorena = true;
  vojdi({ stav: "fotka", id: k.person.id });
  $("prehliadac").hidden = false;
  ukazFotku(k, i);
}

function ukazFotku(k, i) {
  const m = k.media[i];
  const inam = (o) => { if (k.media[i + o]) ukazFotku(k, i + o); };
  const plocha = p("div", { class: "platno" });
  const sipka = (o, znak, meno) => p("button", { class: "ikona", "aria-label": meno, disabled: !k.media[i + o], klik: () => inam(o) }, ikona(znak));
  $("prehliadac").replaceChildren(
    p("div", { class: "lista" },
      p("button", { class: "ikona", "aria-label": "Zavrieť fotku", klik: () => history.back() }, ikona("zavri")),
      ...(k.media.length > 1 ? [sipka(-1, "vlavo", "Predošlá fotka"), p("span", {}, `${i + 1} z ${k.media.length}`), sipka(1, "vpravo", "Ďalšia fotka")] : [p("span", {})]),
      ...(k.locked ? [] : [p("button", { class: "ikona", "aria-label": "Ponuka fotky", klik: () => ponukaFotky(k, i) }, ikona("ponuka"))])),
    plocha,
    p("div", { class: "popis" }, p("b", {}, m.title || "Bez popisu"), m.year && p("small", {}, m.year), m.comment && p("div", {}, m.comment)));
  if (!jeObrazok(m)) {
    plocha.append(p("p", { class: "chyba-fotky" }, m.linked_path
      ? `Tento súbor nie je uložený v rodokmeni, je len v počítači:\n${m.linked_path}`
      : "Tento druh súboru vie ukázať Atavia na počítači."));
    return;
  }
  nacitajObrazok(obrazok(m.id)).then((img) => {
    if (!plocha.isConnected) return;
    img.alt = m.title;
    if (!m.ramik) {
      plocha.append(img);
      return void plochaFotky(plocha, img, { potiahnute: inam });
    }
    // označená časť snímky: kde na strane matriky zápis je
    const [w, h] = [img.naturalWidth, img.naturalHeight];
    const cast = p("i", { style: `left:${m.ramik.left / 1e4}%;top:${m.ramik.top / 1e4}%;width:${m.ramik.width / 1e4}%;height:${m.ramik.height / 1e4}%;border-width:${Math.max(w, h) / 130}px` });
    const obal = p("div", { class: "s-ramikom", style: `width:${w}px;height:${h}px` }, img, cast);
    plocha.append(obal);
    plocha2D(plocha, obal, w, h, { potiahnute: inam });
  }, () => plocha.append(p("p", { class: "chyba-fotky" }, "Obrázok sa nedá zobraziť.")));
}

async function ponukaFotky(k, i) {
  const m = k.media[i];
  try {
    const f = await invoke("fotka", { id: m.id });
    const inde = [f.persons > 1 && tvar(f.persons, "osoba", "osoby", "osôb"), f.citations > 0 && "zápis z matriky"].filter(Boolean).join(", ");
    const v = await vyberMoznost(m.title || "Fotka", [
      { text: "Použiť ako portrét", popis: `Vybrať výrez pre: ${k.person.name || "osobu"}`, vypnute: !jeObrazok(m) },
      "Upraviť popis",
      { text: "Odobrať len tejto osobe", popis: "V rodokmeni ostane", vypnute: f.persons < 2 },
      { text: "Odstrániť z rodokmeňa", popis: inde ? `Zmizne všade, používa ju: ${inde}` : "Dá sa vrátiť krokom späť" },
    ]);
    if (v === 0) vyrezPortretu(k, m);
    else if (v === 1) popisFotky(k, m);
    else if (v === 2 || v === 3) {
      const z = await invoke("odober_fotku", { id: m.id, osoba: v === 2 ? k.person.id : null });
      prevezmi(z);
      ozvena(z.historia.undo);
      history.back();
      ukazOsobu(k.person.id);
    }
  } catch (e) {
    await ohlas(e);
  }
}

function popisFotky(k, m) {
  zavriFotku();
  const u = { kind: m.kind, title: m.title, year: m.year, comment: m.comment };
  otvorFormular("Popis fotky", [
    prepinac("Druh", { photo: "Fotka", document: "Dokument" }, u.kind, (v) => { u.kind = v; }),
    skupinaPoli("Popis", jeObrazok(m) && p("img", { class: "nahlad", src: obrazok(m.id), alt: "Náhľad" }),
      pole("Názov", u.title, (v) => { u.title = v; }),
      pole("Rok", u.year, (v) => { u.year = v; }, { inputmode: "numeric" }),
      pole("Poznámka", u.comment, (v) => { u.comment = v; }, { viac: true })),
  ], () => invoke("uprav_fotku", { id: m.id, udaje: u }), k.person.id);
}

// ── portrét ────────────────────────────────────────────────────────────────
async function vyrezPortretu(k, m) {
  const plocha = p("div", { class: "platno" });
  const ulozit = p("button", { class: "tlacidlo hlavne" }, "Uložiť");
  $("prehliadac").replaceChildren(
    p("div", { class: "lista" },
      p("button", { class: "ikona", "aria-label": "Zrušiť výrez", klik: () => history.back() }, ikona("zavri")),
      p("span", {}, "Posuň a priblíž tvár do rámika"), ulozit),
    plocha);
  try {
    const img = await nacitajObrazok(obrazok(m.id));
    if (!plocha.isConnected) return;
    // rámik 3 : 4 uprostred
    const ramik = () => {
      const h = Math.min(plocha.clientHeight * 0.8, plocha.clientWidth * 0.8 * 4 / 3);
      const w = h * 3 / 4;
      return { x: (plocha.clientWidth - w) / 2, y: (plocha.clientHeight - h) / 2, w, h };
    };
    const okraj = p("div", { class: "ramik" });
    const umiestni = () => { const r = ramik(); Object.assign(okraj.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` }); };
    plocha.append(img, okraj);
    umiestni();
    new ResizeObserver(umiestni).observe(plocha);
    const f = plochaFotky(plocha, img, { ramik });
    ulozit.addEventListener("click", async () => {
      ulozit.disabled = true;
      try {
        const r = f.vyrez();
        const platno = document.createElement("canvas");
        // malý výrez zbytočne nezväčšovať
        platno.width = Math.round(Math.min(600, Math.max(150, r.w)));
        platno.height = Math.round(platno.width * 4 / 3);
        const c = platno.getContext("2d");
        c.imageSmoothingQuality = "high";
        c.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, platno.width, platno.height);
        const z = await invoke("nastav_portret", { osoba: k.person.id, vyrez: await naBase64(await naJpg(platno, 0.9)), fotka: null });
        prevezmi(z);
        ozvena(z.historia.undo);
        history.back();
        ukazOsobu(k.person.id);
      } catch (e) {
        ulozit.disabled = false;
        await ohlas(e);
      }
    });
  } catch (e) {
    await ohlas(e);
    history.back();
  }
}

const jePortret = (m) => /^Portrét/.test(m.title);

/** Výber portrétu: odložené portréty jedným ťuknutím, z ostatných fotiek sa robí nový výrez. */
function ponukaPortretu(k) {
  if (k.locked) return;
  const d = $("okno");
  const nastav = async (fotka) => {
    d.close();
    try {
      const z = await invoke("nastav_portret", { osoba: k.person.id, vyrez: null, fotka });
      prevezmi(z);
      ozvena(z.historia.undo);
      ukazOsobu(k.person.id);
    } catch (e) {
      await ohlas(e);
    }
  };
  const obr = (id) => p("img", { src: obrazok(id), alt: "" });
  const teraz = k.person.portrait;
  const portrety = k.media.filter((m) => jeObrazok(m) && jePortret(m) && m.id !== teraz);
  const fotky = k.media.filter((m) => jeObrazok(m) && !jePortret(m));
  d.replaceChildren(
    p("div", { class: "hlava-okna" }, p("h2", {}, "Portrét"),
      p("button", { class: "ikona", "aria-label": "Zrušiť", klik: () => d.close() }, ikona("zavri"))),
    p("div", { class: "vyber-portretu" },
      (teraz || portrety.length > 0) && p("div", { class: "portrety" },
        teraz && p("button", { "aria-pressed": "true", "aria-label": "Terajší portrét", klik: () => d.close() }, obr(teraz), p("span", {}, ikona("ano"))),
        portrety.map((m) => p("button", { "aria-pressed": "false", "aria-label": "Použiť tento portrét", klik: () => nastav(m.id) }, obr(m.id)))),
      teraz && p("button", { class: "odkaz odobrat", klik: () => nastav(null) }, ikona("kos"), "Bez portrétu"),
      p("p", { class: "tlmeny" }, "Doterajší portrét sa nestratí, ostane medzi fotkami osoby."),
      fotky.length > 0 && [p("h3", {}, "Nový výrez z fotky"),
        p("div", { class: "portrety stvorce" }, fotky.map((m) => p("button", { "aria-label": `Výrez z fotky: ${m.title || "Fotka"}`, klik: () => {
          d.close();
          fotkaOtvorena = true;
          vojdi({ stav: "fotka", id: k.person.id });
          $("prehliadac").hidden = false;
          vyrezPortretu(k, m);
        } }, obr(m.id))))]));
  d.showModal();
}
