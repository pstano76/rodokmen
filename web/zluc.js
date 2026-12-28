"use strict";
// Tá istá osoba zapísaná dvakrát: ponuka dvojíc, porovnanie vedľa seba a zlúčenie.

async function obsahZdvojenych() {
  const dvojice = await invoke("zdvojene");
  return p("div", { class: "obsah" },
    p("p", { class: "pocet", role: "status" }, dvojice.length ? `${tvar(dvojice.length, "dvojica", "dvojice", "dvojíc")} na posúdenie` : "Nikto nevyzerá zapísaný dvakrát."),
    dvojice.map((d) => p("button", { class: "osoba dvojnici", klik: () => { zavriPrehlad(); otvorZlucenie(d.a.id, d.b.id, true); } },
      [d.a, d.b].map((o) => p("span", {}, p("b", {}, o.name || "Bez mena"), roky(o) && p("small", {}, roky(o)))),
      p("small", {}, `Zhoda ${d.score} %: ${d.reasons.join(", ")}`))));
}

/** Z karty osoby: vybrať, s kým sa má zlúčiť. Najprv sa ponúknu osoby s rovnakým priezviskom. */
async function zlucSInou(k) {
  const id = k.person.id, ja = osoby.find((o) => o.id === id);
  const rovnake = osoby.filter((o) => o.id !== id && ja.surname && bezDiakritiky(o.surname) === bezDiakritiky(ja.surname))
    .sort((a, b) => (bezDiakritiky(b.given) === bezDiakritiky(ja.given)) - (bezDiakritiky(a.given) === bezDiakritiky(ja.given))).slice(0, 30);
  const o = await vyberOsobu("Zlúčiť s inou osobou", [id], rovnake, `Kto je v rodokmeni druhý zápis tej istej osoby ako ${k.person.name || "táto"}?`);
  if (o) await otvorZlucenie(id, o.id, false);
}

async function otvorZlucenie(ostane, zanikne, zoZoznamu) {
  const obsah = p("div", {});
  let volby = {}, zamknute = [];
  const nakresli = async () => {
    const [n, a, b] = await Promise.all([invoke("porovnaj_osoby", { ostane, zanikne }), invoke("karta", { id: ostane }), invoke("karta", { id: zanikne })]);
    // vnútorné číslo osoby zo starého programu tu nikto nerieši, ostane to, ktoré má ponechaná
    n.conflicts = n.conflicts.filter((c) => c.key !== "ident");
    for (const x of [n.keep, n.remove]) x.facts = x.facts.filter((f) => f.label !== "Identifikátor");
    volby = {};
    zamknute = [a, b].filter((k) => k.locked).map((k) => k.person.name || "Bez mena");
    const hlava = (o, ostava) => p("button", { type: "button", class: "strana", "aria-pressed": String(ostava), klik: () => { if (!ostava) vymen(); } },
      p("b", {}, o.name || "Bez mena"), p("small", {}, ostava ? "ostane" : "zanikne"),
      o.portrait && p("img", { src: obrazok(o.portrait), alt: "" }));
    const hodnoty = (strana) => {
      const m = new Map();
      for (const f of strana.facts) m.set(f.label, [...(m.get(f.label) ?? []), f.value]);
      return m;
    };
    const [ha, hb] = [hodnoty(n.keep), hodnoty(n.remove)];
    const rozdiel = (c) => {
      const zvol = (v) => { volby[c.key] = v; };
      if (c.finer) zvol(true);
      const moznost = (text, media, v) => {
        const r = p("input", { type: "radio", name: `rozdiel-${c.key}`, checked: v === c.finer });
        r.addEventListener("change", () => zvol(v));
        return p("label", { class: "zaskrtnutie" }, r, media ? p("img", { src: obrazok(media), alt: v ? "Portrét druhej osoby" : "Terajší portrét" }) : p("span", {}, text || "nič"));
      };
      return p("fieldset", { class: "rozdiel" }, p("legend", {}, c.subject && c.subject !== n.keep.person.name ? `${c.label} (${c.subject})` : c.label),
        moznost(c.this_value, c.this_media, false), moznost(c.other_value, c.other_media, true));
    };
    obsah.replaceChildren(...[
      zamknute.length && p("p", { class: "upozornenie", role: "status" }, `Zamknutá osoba: ${zamknute.join(", ")}. Zlúčiť sa dajú až po odomknutí v ponuke ⋮ na jej karte.`),
      skupinaPoli("Je to tá istá osoba?",
        p("p", { class: "tlmeny" }, "Ťukni na tú, ktorá má ostať."),
        p("div", { class: "porovnanie" }, hlava(n.keep.person, true), hlava(n.remove.person, false),
          [...new Set([...ha.keys(), ...hb.keys()])].map((l) => [p("h3", {}, l), ...[ha, hb].map((h) => p("div", { class: h.has(l) ? "" : "tlmeny" }, h.get(l)?.join("\n") ?? "nezapísané"))]))),
      skupinaPoli("Čo sa líši",
        n.conflicts.length ? [p("p", { class: "tlmeny" }, "Vyber, ktorý údaj ostane. Čo má len jedna z nich, sa doplní samo."), n.conflicts.map(rozdiel)] : p("p", {}, "Údaje sa nikde nelíšia, stačí zlúčiť."),
        p("p", { class: "tlmeny" }, "Rodina, fotky a pramene oboch sa spoja. Vrátiť sa to dá krokom späť.")),
      zoZoznamu && p("div", { class: "policka dolna" }, p("button", { type: "button", class: "tlacidlo", klik: rozne }, "Nie sú totožné")),
    ].filter(Boolean));
  };
  const vymen = async () => {
    [ostane, zanikne] = [zanikne, ostane];
    try { await nakresli(); } catch (e) { await ohlas(e); }
  };
  const rozne = async () => {
    try {
      const z = await invoke("nie_su_totozne", { a: ostane, b: zanikne });
      formular = null;
      prevezmi(z);
      ozvena(z.historia.undo);
      history.back();
    } catch (e) {
      await ohlas(e);
    }
  };
  try { await nakresli(); } catch (e) {
    if (zoZoznamu) ukazPrehlad();
    return void ohlas(e);
  }
  await otvorFormular("Zlúčiť osoby", obsah, async () => {
    if (!zamknute.length) return invoke("zluc_osoby", { ostane, zanikne, volby });
    await okno({ nadpis: "Osoba je zamknutá", text: `Najprv odomkni: ${zamknute.join(", ")}. Odomkneš ju v ponuke ⋮ na jej karte.` });
    return null;
  }, otvorena, true, "Zlúčiť");
}
