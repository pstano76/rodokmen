"use strict";
// Pramene: kniha alebo listina, a zápisy z nej. Jeden zápis môže dokladať viac údajov aj viac osôb.

const BEZ_KNIHY = "Bez uvedenej knihy";
const nazovPramena = (s) => s.unsorted ? BEZ_KNIHY : s.title || "Prameň bez názvu";

/** „Narodenie 12.3.1885“, „Povolanie: roľník“; bez druhu ide o osobu všeobecne. */
function nazovFaktu(f) {
  if (!f.kind) return "Údaje o osobe";
  const n = POPISY.events[f.kind] ?? f.kind;
  return [f.description && !JEDINE_UDALOSTI.includes(f.kind) ? `${n}: ${f.description}` : n, f.date].filter(Boolean).join(" ");
}

/** Zápisy na karte: ten istý zápis pri viacerých údajoch je v zozname raz. */
function zapisyKarty(k) {
  const zapisy = new Map();
  const pridaj = (c, udaj) => {
    const kluc = c.share ? `s${c.share}` : c.id;
    if (!zapisy.has(kluc)) zapisy.set(kluc, { c, doklada: [], nazov: k.pramene.find(([id]) => id === c.source)?.[1] || BEZ_KNIHY });
    zapisy.get(kluc).doklada.push(udaj);
  };
  for (const u of [...k.events, ...k.unions.flatMap((z) => z.events)]) for (const c of u.citations) pridaj(c, { kind: u.kind, date: "", description: "" });
  for (const c of k.citations) pridaj(c, { kind: null });
  return [...zapisy.values()];
}
const coDoklada = (z) => {
  const dalsie = z.c.shared + 1 - z.doklada.length;
  return `Dokladá: ${[...new Set(z.doklada.map(nazovFaktu))].join(", ")}${dalsie > 0 ? ` a ${tvar(dalsie, "ďalší údaj", "ďalšie údaje", "ďalších údajov")}` : ""}`;
};

function riadokZapisu(k, z) {
  return p("button", { class: "osoba zapis", klik: () => ukazZapis(k, z) },
    z.c.images.length ? p("img", { src: obrazok(z.c.images[0]), alt: "", loading: "lazy" }) : p("span", { class: "kniha" }, ikona("kniha")),
    p("span", {}, p("b", {}, z.nazov), z.c.page && p("small", {}, z.c.page), p("small", {}, coDoklada(z))));
}
function oddielPramenov(k) {
  const zapisy = zapisyKarty(k);
  if (!zapisy.length && k.locked) return null;
  return cast("Pramene", oddiel("Pramene", zapisy.length ? zapisy.map((z) => riadokZapisu(k, z)) : p("span", {})), k, ["pridaj", "Pridať zápis z prameňa", () => upravZapis(k, null)]);
}

/** Z údaja na karte rovno k jeho zápisu, pri viacerých najprv výber. */
async function zapisyUdaja(citacie) {
  const k = kartaOsoby;
  const moje = zapisyKarty(k).filter((z) => citacie.some((c) => c.id === z.c.id || (c.share && c.share === z.c.share)));
  const v = moje.length > 1 ? await vyberMoznost("Pramene k údaju", moje.map((z) => ({ text: z.nazov, popis: z.c.page }))) : 0;
  if (v !== null) await ukazZapis(k, moje[v]);
}

async function otvorOdkaz(adresa) {
  try { await invoke("otvor_odkaz", { adresa }); } catch (e) { await ohlas(e); }
}
const odkazNaWeb = (adresa) => p("button", { type: "button", class: "odkaz sikmy", klik: () => otvorOdkaz(adresa) }, ikona("odkaz"), p("span", {}, "Otvoriť odkaz", p("small", {}, adresa)));

/** Celý zápis v okne: prepis, koho sa týka, snímky a odkaz. */
async function ukazZapis(k, z) {
  const c = z.c;
  let skupiny, snimky;
  try {
    skupiny = await invoke("co_doklada", { osoba: k.person.id, ostatni: [], zapis: c.id });
    snimky = await Promise.all(c.images.map((id) => invoke("fotka", { id })));
  } catch (e) {
    return void ohlas(e);
  }
  const d = $("okno");
  const fotky = snimky.map((f) => ({ ...f, has_data: f.embedded, comment: c.note, ramik: c.frames.find((r) => r.media === f.id) }));
  const doklada = skupiny.map((g) => [g.person, g.items.filter((i) => i.checked)]).filter(([, i]) => i.length);
  d.replaceChildren(
    p("div", { class: "hlava-okna" }, p("h2", {}, z.nazov),
      !k.locked && p("button", { class: "ikona", "aria-label": "Upraviť zápis", klik: () => { d.close(); upravZapis(k, c); } }, ikona("uprav")),
      p("button", { class: "ikona", "aria-label": "Zavrieť", klik: () => d.close() }, ikona("zavri"))),
    p("div", { class: "obsah-zapisu" },
      p("dl", {},
        c.page && udaj("Strana, číslo zápisu", c.page),
        udaj("Dokladá", doklada.map(([o, i]) => `${o.name || "Bez mena"}: ${i.map(nazovFaktu).join(", ")}`.replace(": Údaje o osobe", ": údaje o osobe")).join("\n")),
        c.note && udaj("Prepis alebo poznámka", c.note)),
      c.url && odkazNaWeb(c.url),
      fotky.length > 0 && p("div", { class: "mriezka" }, fotky.map((m, i) =>
        p("button", { "aria-label": `Snímka ${i + 1}`, klik: () => { d.close(); otvorFotku({ person: k.person, locked: true, media: fotky }, i); } },
          jeObrazok(m) ? p("img", { src: obrazok(m.id), alt: "" }) : m.title || "Súbor")))));
  d.showModal();
}

// ── zápis: formulár ────────────────────────────────────────────────────────
async function upravZapis(k, c) {
  const id = k.person.id;
  let skupiny, pramene;
  try {
    [skupiny, pramene] = await Promise.all([invoke("co_doklada", { osoba: id, ostatni: [], zapis: c?.id ?? null }), invoke("pramene")]);
  } catch (e) {
    return void ohlas(e);
  }
  const u = c ? { ...c, images: [...c.images] } : { id: null, source: 0, page: "", url: "", note: "", images: [], frames: [], share: null };
  let kniha = k.pramene.find(([p]) => p === c?.source)?.[1] ?? "";
  const nove = []; // { blob, url } vybraté teraz

  // čo zápis dokladá
  const volby = new Map();
  const ostatni = [];
  const kluc = (g, i) => (i.event ? `e${i.event}` : `p${g.person.id}`);
  const ucelPolozky = (g, i) => {
    const kl = kluc(g, i);
    // sobáš majú obaja partneri, zaškrtnutie platí spoločne
    if (!volby.has(kl)) volby.set(kl, { ciel: { event: i.event, person: i.event ? null : g.person.id }, bolo: i.checked, je: i.checked, polia: [] });
    const v = volby.get(kl);
    const z = p("input", { type: "checkbox", checked: v.je, disabled: g.locked });
    v.polia.push(z);
    z.addEventListener("change", () => { v.je = z.checked; for (const x of v.polia) x.checked = v.je; });
    return p("label", { class: "zaskrtnutie" }, z, p("span", {}, nazovFaktu(i), i.place && p("small", { class: "tlmeny" }, `, ${i.place}`)));
  };
  const vztah = (g) => ({ father: "otec", mother: "matka", parent: "rodič" })[g.relation] ?? "";
  const zaznamOsoby = (g, otvorit) => g.relation === "self"
    ? p("div", {}, g.items.map((i) => ucelPolozky(g, i)))
    : p("details", { class: "podrobnosti", open: otvorit || g.items.some((i) => i.checked) },
      p("summary", {}, [g.person.name || "Bez mena", vztah(g), g.locked && "zamknutá osoba"].filter(Boolean).join(", ")), g.items.map((i) => ucelPolozky(g, i)));
  const ucely = p("div", {}, skupiny.map((g) => zaznamOsoby(g)));
  const dalsia = p("button", { type: "button", class: "odkaz", klik: async () => {
    const o = await vyberOsobu("Koho ešte sa zápis týka?", [...skupiny.map((g) => g.person.id), ...ostatni]);
    if (!o) return;
    try {
      const g = (await invoke("co_doklada", { osoba: id, ostatni: [o.id], zapis: c?.id ?? null })).find((x) => x.person.id === o.id);
      ostatni.push(o.id);
      ucely.append(zaznamOsoby(g, true));
      if (formular) formular.zmeneny = true;
    } catch (e) {
      await ohlas(e);
    }
  } }, "Iná osoba");

  // snímky
  const mriezka = p("div", { class: "snimky" });
  const kresliSnimky = () => mriezka.replaceChildren(
    ...u.images.map((m) => snimka(obrazok(m), () => u.images.splice(u.images.indexOf(m), 1))),
    ...nove.map((f) => snimka(f.url, () => { URL.revokeObjectURL(f.url); nove.splice(nove.indexOf(f), 1); })));
  const snimka = (src, prec) => p("div", {}, p("img", { src, alt: "Snímka zápisu" }),
    p("button", { type: "button", class: "ikona", "aria-label": "Odobrať snímku", klik: () => { prec(); if (formular) formular.zmeneny = true; kresliSnimky(); } }, ikona("kos")));
  kresliSnimky();
  const vstup = (moznosti) => {
    const v = p("input", { type: "file", accept: "image/*", hidden: true, ...moznosti });
    v.addEventListener("change", async () => {
      const subory = [...v.files].slice(0, NAJVIAC_NARAZ);
      v.value = "";
      try {
        praca("Pripravujem snímku…");
        for (const s of subory) { const blob = await pripravFotku(s); nove.push({ blob, url: URL.createObjectURL(blob) }); }
        if (formular) formular.zmeneny = true;
      } catch (e) {
        praca();
        await ohlas(e);
      }
      praca();
      kresliSnimky();
    });
    return v;
  };
  const galeria = vstup({ multiple: true }), fotoaparat = vstup({ capture: "environment" });
  const pridajSnimku = async () => {
    const mozne = k.media.filter((m) => jeObrazok(m) && !u.images.includes(m.id));
    const v = await vyberMoznost("Pridať snímku", [{ ikona: "galeria", text: "Z galérie" }, { ikona: "foto", text: "Odfotiť" },
      ...(mozne.length ? [{ ikona: "osoba", text: "Z fotiek osoby" }] : [])]);
    if (v === null) return;
    if (v < 2) return void [galeria, fotoaparat][v].click();
    const m = await vyberFotku(mozne);
    if (!m) return;
    u.images.push(m.id);
    if (formular) formular.zmeneny = true;
    kresliSnimky();
  };

  const odstranit = c && odoberanie("Odstrániť zápis", async () => {
    const n = [...volby.values()].filter((v) => v.bolo).length;
    const ano = await okno({ nadpis: "Odstrániť zápis?", text: `${n > 1 ? `Zmizne pri všetkých údajoch, ktoré dokladá (${n}).` : "Zmizne pri údaji, ktorý dokladá."} Samotné údaje aj prameň v rodokmeni ostanú.`, ano: "Odstrániť", nie: "Ponechať" });
    if (!ano) return;
    try {
      const z = await invoke("zmaz_zapis", { osoba: id, zapis: c });
      formular = null;
      prevezmi(z);
      ozvena(z.historia.undo);
      history.back();
    } catch (e) {
      await ohlas(e);
    }
  });

  await otvorFormular(c ? "Upraviť zápis" : `Zápis z prameňa: ${k.person.name || "bez mena"}`, [
    skupinaPoli("Prameň",
      pole("Kniha alebo listina", kniha, (v) => { kniha = v; }, { list: "pramene", placeholder: "napr. Matrika N 1784–1830, Čadca" }),
      p("datalist", { id: "pramene" }, pramene.filter((s) => !s.unsorted).map((s) => p("option", { value: s.title }))),
      p("p", { class: "tlmeny" }, "Knihu, ktorá tu už je, vyber z ponuky. Nová sa založí sama."),
      pole("Strana, číslo zápisu", u.page, (v) => { u.page = v; }),
      pole("Odkaz na snímku", u.url, (v) => { u.url = v; }, { inputmode: "url", autocapitalize: "none" }),
      pole("Prepis alebo poznámka", u.note, (v) => { u.note = v; }, { viac: true })),
    skupinaPoli("Čo zápis dokladá", ucely, dalsia),
    skupinaPoli("Snímky", mriezka, galeria, fotoaparat, p("button", { type: "button", class: "odkaz", klik: pridajSnimku }, "Pridať snímku")),
    odstranit && p("div", { class: "policka dolna" }, odstranit),
  ], async () => {
    const v = [...volby.values()];
    if (![kniha, u.page, u.url, u.note].some((t) => t.trim()) && !u.images.length && !nove.length) {
      await okno({ nadpis: "Zápis je prázdny", text: "Vyplň aspoň knihu, stranu alebo poznámku." });
      return null;
    }
    if (!v.some((x) => x.je)) {
      await okno({ nadpis: "Čo zápis dokladá?", text: "Zaškrtni aspoň jeden údaj. Ak sa zápis netýka žiadnej udalosti, zvoľ Údaje o osobe." });
      return null;
    }
    praca("Ukladám…");
    try {
      const fotky = [];
      for (const f of nove) fotky.push({ druh: "document", nazov: "", rok: "", data: await naBase64(f.blob) });
      const z = await invoke("uloz_zapis", { osoba: id, ostatni, pramen: kniha, fotky, zapis: {
        ...u, frames: u.frames.filter((r) => u.images.includes(r.media)),
        link: v.filter((x) => x.je && !x.bolo).map((x) => x.ciel), unlink: v.filter((x) => !x.je && x.bolo).map((x) => x.ciel) } });
      nove.forEach((f) => URL.revokeObjectURL(f.url));
      return z;
    } finally {
      praca();
    }
  }, id);
}

/** Výber jednej z fotiek osoby. */
function vyberFotku(fotky) {
  return new Promise((hotovo) => {
    const d = $("okno");
    let vybrana = null;
    d.replaceChildren(p("div", { class: "hlava-okna" }, p("h2", {}, "Fotka osoby"),
      p("button", { class: "ikona", "aria-label": "Zrušiť", klik: () => d.close() }, ikona("zavri"))),
      p("div", { class: "vyber-portretu" }, p("div", { class: "portrety stvorce" }, fotky.map((m) =>
        p("button", { "aria-label": m.title || "Fotka", klik: () => { vybrana = m; d.close(); } }, p("img", { src: obrazok(m.id), alt: "" }))))));
    d.addEventListener("close", () => hotovo(vybrana), { once: true });
    d.showModal();
  });
}

// ── prehľad prameňov ───────────────────────────────────────────────────────
const pocetZapisov = (n) => tvar(n, "zápis", "zápisy", "zápisov");
async function obsahPramenov() {
  const vsetky = (await invoke("pramene")).sort((a, b) => a.unsorted - b.unsorted || abeceda.compare(a.title, b.title));
  return p("div", { class: "obsah" },
    p("p", { class: "pocet", role: "status" }, vsetky.length ? tvar(vsetky.length, "prameň", "pramene", "prameňov") : "Zatiaľ tu nie je žiadny prameň."),
    !vsetky.length && p("p", { class: "tlmeny" }, "Matriku, listinu alebo knihu pridáš na karte osoby ikonou + pri nadpise Pramene."),
    vsetky.map((s) => p("button", { class: "osoba zapis", klik: () => otvorPramen(s.id) },
      p("span", { class: "kniha" }, ikona("kniha")),
      p("span", {}, p("b", {}, nazovPramena(s)), (s.repository || s.author) && p("small", {}, [s.author, s.repository].filter(Boolean).join(", ")),
        p("small", {}, pocetZapisov(s.records))))));
}

function otvorPramen(id) {
  vojdi({ stav: "prehlad", pramen: id });
  ukazPramen(id);
}
async function ukazPramen(id) {
  const moja = ++prehladZiadost;
  let s, vsetky, pouzitia;
  try {
    vsetky = await invoke("pramene");
    s = vsetky.find((x) => x.id === id);
    pouzitia = s ? await invoke("pouzitia_pramena", { id }) : [];
  } catch (e) {
    return void ohlas(e);
  }
  if (moja !== prehladZiadost) return;
  if (!s) return void history.back(); // medzitým odstránený alebo vrátený krokom späť
  const zapisy = new Map();
  for (const x of pouzitia) {
    const kl = x.share ? `s${x.share}` : x.citation;
    if (!zapisy.has(kl)) zapisy.set(kl, []);
    zapisy.get(kl).push(x);
  }
  const tl = (znak, meno, klik) => p("button", { class: "ikona", "aria-label": meno, title: meno, klik }, ikona(znak));
  const ine = vsetky.filter((x) => x.id !== id && !x.unsorted);
  $("prehlad").dataset.pramen = id;
  $("prehlad").replaceChildren(
    p("div", { class: "hlava" }, p("div", { class: "lista" },
      tl("spat", "Späť", () => history.back()), p("h1", {}, "Prameň"), p("span", { class: "vypln" }),
      !s.unsorted && tl("uprav", "Upraviť prameň", () => upravPramen(s)),
      tl("ponuka", "Ponuka prameňa", () => zPonuky(nazovPramena(s), [
        [{ ikona: "zluc", text: "Zlúčiť s iným prameňom", popis: ine.length ? "Tá istá kniha zapísaná dvakrát" : "Iný tu zatiaľ nie je", vypnute: !ine.length }, () => spojPramen(s, ine)],
        [{ ikona: "kos", text: "Odstrániť prameň", trieda: "odstranit" }, () => zmazPramen(s)]])))),
    p("div", { class: "telo-prehladu" }, p("div", { class: "obsah pramen" },
      p("h2", {}, nazovPramena(s)),
      p("dl", {}, [["Pôvodca", s.author], ["Archív", s.repository], ["Signatúra", s.call_number], ["Poznámka", s.note]].map(([n, h]) => h && udaj(n, h))),
      s.url && odkazNaWeb(s.url),
      p("p", { class: "pocet" }, zapisy.size ? pocetZapisov(zapisy.size) : "Z tohto prameňa zatiaľ nie je žiadny zápis."),
      [...zapisy.values()].map((z) => p("div", { class: "zaznam" }, p("b", {}, z[0].page || "Bez strany"),
        z.map((x) => p("div", {}, x.people.map((o, i) => [i > 0 && " a ", menoVPrehlade(o)]), p("small", {}, `, ${nazovFaktu({ kind: x.event_kind, date: x.date, description: "" }).toLowerCase()}`))),
        z[0].note && p("p", { class: "tlmeny" }, z[0].note))))));
  $("prehlad").hidden = false;
}

async function upravPramen(s) {
  const u = Object.fromEntries(["title", "author", "repository", "call_number", "url", "note", "scope", "document"].map((x) => [x, s[x]]));
  zavriPrehlad();
  await otvorFormular("Upraviť prameň", [skupinaPoli("Prameň",
    pole("Názov", u.title, (v) => { u.title = v; }),
    pole("Pôvodca", u.author, (v) => { u.author = v; }, { placeholder: "fara, úrad, autor knihy" }),
    pole("Archív", u.repository, (v) => { u.repository = v; }),
    pole("Signatúra", u.call_number, (v) => { u.call_number = v; }),
    pole("Odkaz", u.url, (v) => { u.url = v; }, { inputmode: "url", autocapitalize: "none" }),
    pole("Poznámka", u.note, (v) => { u.note = v; }, { viac: true }),
    s.records > 1 && p("p", { class: "tlmeny" }, `Zmena sa ukáže pri všetkých zápisoch z tohto prameňa (${s.records}).`))],
  async () => {
    if (u.title.trim()) return invoke("uprav_pramen", { id: s.id, udaje: u });
    await okno({ nadpis: "Chýba názov", text: "Prameň musí mať názov." });
    return null;
  }, otvorena);
}

async function spojPramen(s, ine) {
  const v = await vyberMoznost("Do ktorého prameňa zápisy presunúť?", ine.map((x) => ({ text: nazovPramena(x), popis: pocetZapisov(x.records) })),
    `${nazovPramena(s)} potom zanikne. Čo má vyplnené navyše, sa doplní do vybraného.`);
  if (v === null) return;
  try {
    const z = await invoke("spoj_pramene", { ostane: ine[v].id, zanikne: s.id });
    prevezmi(z);
    ozvena(z.historia.undo);
    history.replaceState({ ...history.state, pramen: ine[v].id }, "");
    ukazPramen(ine[v].id);
  } catch (e) {
    await ohlas(e);
  }
}
async function zmazPramen(s) {
  const ano = await okno({ nadpis: `Odstrániť: ${nazovPramena(s)}?`,
    text: s.records ? `Zmiznú aj zápisy z neho pri osobách (${s.records}). Údaje osôb ostanú. Vrátiť sa to dá krokom späť.` : "Nemá žiadne zápisy. Vrátiť sa to dá krokom späť.",
    ano: "Odstrániť", nie: "Ponechať" });
  if (!ano) return;
  try {
    const z = await invoke("zmaz_pramen", { id: s.id });
    prevezmi(z);
    ozvena(z.historia.undo);
    history.back();
  } catch (e) {
    await ohlas(e);
  }
}
