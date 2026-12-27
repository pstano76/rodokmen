"use strict";
// Prevody medzi kartou osoby a údajmi, ktoré prijíma jadro. Bez stránky, dajú sa skúšať samostatne.
//
// Jadro pri zápise nahradí VŠETKY mená, udalosti, údaje a poznámky osoby tým, čo dostane.
// Preto sa vždy posiela celá osoba a formulár v nej prepíše len to, čo ukazuje.
// Pramene a hľadania sa neposielajú: vtedy ich jadro nechá bez zmeny. Skupiny len z formulára.

const prazdneMeno = (kind) => ({ given: "", surname: "", prefix_title: "", suffix_title: "", kind });
const prazdnaUdalost = (kind) => ({ id: null, kind, date: "", place: "", description: "", details: [], primary: false, unverified: false, verify_note: "" });

const udalostNaZapis = (u) => ({
  id: u.id, kind: u.kind, date: u.date, place: u.place, description: u.description,
  details: u.details.map((d) => ({ ...d })),
  primary: u.primary, unverified: u.unverified, verify_note: u.verify_note,
});

function kartaNaZapis(k) {
  return {
    sex: k.person.sex,
    living: k.person.living,
    locked: k.locked,
    names: k.names.map((m) => ({ ...m })),
    events: k.events.map(udalostNaZapis),
    attributes: k.attributes.map((a) => ({ kind: a.kind, value: a.value })),
    notes: k.notes.map((n) => ({ kind: n.kind, text: n.text })),
  };
}

const novaOsoba = (sex, priezvisko) => ({
  sex, living: true, locked: false,
  names: [{ ...prazdneMeno("Primary"), surname: priezvisko }],
  events: [], attributes: [], notes: [],
});

/** Prvok daného druhu; ak chýba, pridá sa prázdny. Prázdne jadro neukladá. */
function najdi(zoznam, kind, vytvor) {
  let x = zoznam.find((y) => y.kind === kind);
  if (!x) zoznam.push((x = vytvor(kind)));
  return x;
}

/** Ženský tvar priezviska na predvyplnenie. Vo formulári sa dá prepísať. */
function zenskePriezvisko(p) {
  const s = p.trim();
  if (!s || /(ová|á|í)$/i.test(s)) return s;
  if (/ý$/.test(s)) return `${s.slice(0, -1)}á`;
  if (/[aoeě]$/i.test(s)) return `${s.slice(0, -1)}ová`;
  return `${s}ová`;
}
/** Zo ženského tvaru sa mužský spoľahlivo odvodiť nedá, vtedy ostane prázdny. */
const muzskePriezvisko = (p) => (/á$/i.test(p.trim()) ? "" : p.trim());
const priezviskoPre = (zaklad, sex) => (sex === "Female" ? zenskePriezvisko(zaklad) : muzskePriezvisko(zaklad));

const hlavneMeno = (k) => k.names.find((m) => m.kind === "Primary") ?? k.names[0];
const rodnePriezvisko = (k) => k.names.find((m) => m.kind === "Birth" && m.surname)?.surname || hlavneMeno(k)?.surname || "";

function priezviskoRodicov(k) {
  if (k.person.sex === "Male") return rodnePriezvisko(k);
  const otec = k.parents[0]?.father;
  return otec?.surname || otec?.birth_surname || rodnePriezvisko(k);
}
function priezviskoDietata(k, zvazok) {
  const vlastne = hlavneMeno(k)?.surname ?? "";
  if (k.person.sex === "Male") return vlastne;
  const otec = zvazok?.partner?.sex === "Male" ? zvazok.partner : null;
  return otec?.surname || otec?.birth_surname || vlastne;
}

/** Ktorého rodiča ešte ide pridať: `{ sex, vztah }`, alebo `null`, keď má oboch. */
function chybajuciRodic(k) {
  const vlastni = k.parents.find((r) => r.relation === "birth");
  if (!vlastni) return { sex: "Male", vztah: k.parents.length ? "other_parents" : "parent" };
  if (vlastni.father && vlastni.mother) {
    // vedľa vlastnej matky je len adoptívny alebo nevlastný otec (alebo naopak)
    if (vlastni.father_relation === vlastni.mother_relation) return null;
    if (vlastni.mother_relation === "birth") return { sex: "Male", vztah: "other_parents" };
    return vlastni.father_relation === "birth" ? { sex: "Female", vztah: "other_parents" } : null;
  }
  return { sex: vlastni.father ? "Female" : "Male", vztah: "parent" };
}

/** Rodičia, cez ktorých ide pridať nevlastného súrodenca (spoločný je len jeden). */
const vlastniRodicia = (k) => k.parents.filter((r) => r.relation === "birth").flatMap((r) => [r.father, r.mother]).filter(Boolean);

if (typeof module !== "undefined") {
  module.exports = { kartaNaZapis, novaOsoba, najdi, prazdneMeno, prazdnaUdalost, udalostNaZapis, zenskePriezvisko, muzskePriezvisko, priezviskoRodicov, priezviskoDietata, chybajuciRodic };
}
