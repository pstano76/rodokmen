"use strict";
// Hrob osoby: názov miesta a poloha zo zariadenia, z fotky alebo zapísaná ručne.

const NAJVIAC_HLAVICKY = 1 << 20; // poloha je v hlavičke na začiatku fotky
const zapisPolohu = (q) => `${(+q.lat).toFixed(5)}, ${(+q.lon).toFixed(5)}`;

/** Návrh názvu. Hrob má mať vlastný názov, aby sa jeho poloha nezapísala celej obci. */
function navrhHrobu(k) {
  const m = hlavneMeno(k), kto = [m?.surname, m?.given].filter(Boolean).join(" ") || k.person.name;
  const miesto = k.events.find((u) => u.kind === "burial")?.place.trim();
  if (!miesto) return `Hrob ${kto}`.trim();
  return `${miesto}, ${/cint|h[rř]bitov/i.test(miesto) ? "" : "cintorín, "}hrob ${kto}`;
}

/** Časť Hrob na karte. Kto žije, ten ju nemá. */
function hrobNaKarte(k) {
  const h = k.hrob;
  if (!h && (k.locked || k.person.living)) return null;
  return [
    podnadpis(k, "Hrob", h ? ["uprav", "Upraviť hrob", () => upravHrob(k)] : ["pridaj", "Pridať hrob", () => upravHrob(k)]),
    h && p("div", { class: "udaj hrob" },
      p("button", { type: "button", class: "text-odkaz", klik: () => ponukaMiesta(h.miesto) }, h.miesto),
      p("small", {}, h.lat === null ? "Zatiaľ bez polohy" : zapisPolohu(h)),
      h.spolu.length > 0 && p("small", {}, `Spoločný hrob: ${h.spolu.join(", ")}`)),
  ];
}

/** Poloha zariadenia. Prvé meranie býva hrubé, preto chvíľu počká na presnejšie. */
function polohaZariadenia() {
  return new Promise((ok, zle) => {
    if (!navigator.geolocation) return void zle({ text: "Toto zariadenie polohu nepozná." });
    let najlepsia = null, sledovanie = null;
    const koniec = (chyba) => {
      navigator.geolocation.clearWatch(sledovanie);
      clearTimeout(cas);
      if (najlepsia) ok(najlepsia);
      else zle({ text: chyba });
    };
    const cas = setTimeout(() => koniec("Poloha sa nezistila. Zapni v zariadení polohu a skús to vonku, nie v budove."), 25000);
    sledovanie = navigator.geolocation.watchPosition(({ coords: c }) => {
      if (!najlepsia || c.accuracy < najlepsia.presnost) najlepsia = { lat: c.latitude, lon: c.longitude, presnost: c.accuracy };
      praca(`Zisťujem polohu, presnosť ${Math.round(najlepsia.presnost)} m…`);
      if (najlepsia.presnost <= 6) koniec();
    }, (e) => {
      if (e.code === 1) koniec("Aplikácia nemá povolenie na polohu. Povolíš ho v nastaveniach Androidu: Aplikácie, Rodokmeň, Povolenia, Poloha.");
      else if (e.code === 2 && !najlepsia) koniec("Zariadenie svoju polohu teraz nepozná. Zapni v ňom polohu a skús to vonku, nie v budove.");
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 25000 });
  });
}

async function upravHrob(k) {
  const u = kartaNaZapis(k);
  const pohreb = najdi(u.events, "burial", prazdnaUdalost);
  let nazov = k.hrob?.miesto ?? navrhHrobu(k), poloha = k.hrob?.lat != null ? zapisPolohu(k.hrob) : "", fotka = null;
  const zname = (await invoke("mapa_miest", { okolo: null }).catch(() => ({ places: [] }))).places;

  const rada = p("small", { class: "rada", role: "status" });
  const polePolohy = pole("Poloha", poloha, (v) => { poloha = v; rada.textContent = ""; }, { placeholder: "napr. 49.4350, 18.7889" });
  polePolohy.append(rada);
  const nastav = (q, text, pozor = false) => {
    rada.classList.toggle("dobra", !pozor);
    poloha = polePolohy.querySelector("input").value = zapisPolohu(q);
    rada.textContent = text;
    if (formular) formular.zmeneny = true;
  };
  const poleNazvu = pole("Názov hrobu", nazov, (v) => { nazov = v; }, { list: "miesta" });
  poleNazvu.querySelector("input").addEventListener("change", () => {
    const m = zname.find((x) => x.name === nazov.trim() && !x.inherited);
    if (m && !poloha) nastav(m, "Poloha tohto miesta už v rodokmeni je");
  });

  // Bez obmedzenia na obrázky: vlastný výber fotiek Androidu polohu z fotky odstráni, výber súborov nie.
  const subor = p("input", { type: "file", hidden: true });
  const nahlad = p("div", {});
  subor.addEventListener("change", async () => {
    const s = subor.files[0];
    subor.value = "";
    if (!s) return;
    try {
      praca("Čítam fotku…");
      const q = await invoke("poloha_zo_snimky", { data: await naBase64(s.slice(0, NAJVIAC_HLAVICKY)) });
      if (!q) {
        praca();
        return void await okno({ nadpis: "V tejto fotke poloha nie je", text: "Fotoaparát ju zapíše, len keď má ukladanie polohy zapnuté už pri fotení. Z fotky poslanej cez WhatsApp alebo Messenger sa poloha stráca, treba pôvodný súbor." });
      }
      nastav({ lat: q[0], lon: q[1] }, `Poloha z fotky ${s.name}`);
      fotka = await pripravFotku(s).catch(() => null);
      nahlad.replaceChildren();
      if (fotka) {
        const pridat = p("input", { type: "checkbox", checked: true }), blob = fotka;
        pridat.addEventListener("change", () => { fotka = pridat.checked ? blob : null; });
        const url = URL.createObjectURL(blob), img = p("img", { class: "nahlad", src: url, alt: "Vybraná fotka" });
        img.addEventListener("load", () => URL.revokeObjectURL(url));
        nahlad.append(img, p("label", { class: "zaskrtnutie" }, pridat, p("span", {}, "Pridať aj medzi fotky osoby")));
      }
      praca();
    } catch (e) {
      praca();
      await ohlas(e);
    }
  });

  async function zisti() {
    const fotky = await invoke("fotky_s_polohou", { osoba: k.person.id }).catch(() => []);
    const v = await vyberMoznost("Odkiaľ vziať polohu?", [
      { ikona: "navigacia", text: "Som pri hrobe", popis: "Poloha tohto zariadenia" },
      { ikona: "galeria", text: "Z fotky v zariadení", popis: "Ak do nej fotoaparát uložil polohu" },
      ...fotky.map((f) => ({ ikona: "foto", text: `Z fotky: ${f.nazov || "bez názvu"}`, popis: "Už je v rodokmeni pri tejto osobe" })),
    ]);
    if (v === null) return;
    if (v === 1) return void subor.click();
    if (v > 1) return void nastav(fotky[v - 2], `Poloha z fotky: ${fotky[v - 2].nazov || "bez názvu"}`);
    try {
      praca("Zisťujem polohu…");
      const q = await polohaZariadenia();
      praca();
      const hruba = q.presnost > 100;
      nastav(q, hruba
        ? `Pozor, presnosť je len ${Math.round(q.presnost)} m. V povoleniach aplikácie zapni presnú polohu.`
        : `Poloha zariadenia, presnosť asi ${Math.max(1, Math.round(q.presnost))} m`, hruba);
    } catch (e) {
      praca();
      await ohlas(e);
    }
  }

  await otvorFormular(`Hrob: ${k.person.name || "bez mena"}`, [skupinaPoli("Hrob",
    poleNazvu,
    p("p", { class: "tlmeny" }, k.hrob?.spolu.length ? `Hrob je spoločný, zmena platí aj pre: ${k.hrob.spolu.join(", ")}.` : "Spoločný hrob viacerých osôb pomenuj pri všetkých rovnako."),
    polePolohy, subor,
    p("button", { type: "button", class: "tlacidlo", klik: zisti }, ikona("navigacia"), "Zistiť polohu"),
    nahlad)],
    async () => {
      const q = citajPolohu(poloha);
      if (!q) throw { text: poloha.trim() ? "Takto súradnice neprečítam. Zapíš dve čísla oddelené čiarkou, napríklad 49.4350, 18.7889." : "Chýba poloha hrobu. Ťukni na Zistiť polohu alebo zapíš súradnice." };
      pohreb.place = nazov.trim();
      praca("Ukladám…");
      try {
        return await invoke("uloz_hrob", { osoba: k.person.id, udaje: u, hrob: { nazov: pohreb.place, ...q },
          fotka: fotka && { druh: "photo", nazov: "Hrob", rok: "", data: await naBase64(fotka) } });
      } finally {
        praca();
      }
    }, k.person.id);
}
