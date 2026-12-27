// Skúška rozloženia stromov pre všetky osoby rodokmeňa: nič sa neprekrýva, čiary sa nekrížia.
//   node skusky/rozlozenie.mjs <most> <rodokmeň.rodz>
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { rozmiestniPredkov, rozmiestniPotomkov, BOX } = createRequire(import.meta.url)("../web/strom.js");
const [most, vzorka] = process.argv.slice(2);
const tmp = mkdtempSync(join(tmpdir(), "rodokmen-roz-"));
const jadro = spawn(most, [join(tmp, "app"), vzorka, join(tmp, "von")], { stdio: ["pipe", "pipe", "inherit"] });
const cakaju = [];
createInterface({ input: jadro.stdout }).on("line", (l) => cakaju.shift()(JSON.parse(l).r));
const volaj = (prikaz, udaje = {}) => new Promise((ok, zle) => { cakaju.push((r) => ("ok" in r ? ok(r.ok) : zle(new Error(JSON.stringify(r))))); jadro.stdin.write(`${JSON.stringify({ n: 0, prikaz, udaje })}\n`); });

/** Úsečky z cesty zloženej z príkazov M, H a V. */
function usecky(d) {
  const von = [];
  let x = 0, y = 0;
  for (const [, c, a, b] of d.matchAll(/([MHV])([-\d.]+)(?: ([-\d.]+))?/g)) {
    const [nx, ny] = c === "M" ? [+a, +b] : c === "H" ? [+a, y] : [x, +a];
    if (c !== "M") von.push({ x1: Math.min(x, nx), x2: Math.max(x, nx), y1: Math.min(y, ny), y2: Math.max(y, ny) });
    [x, y] = [nx, ny];
  }
  return von;
}
const dotyk = (a, b) => a.x1 <= b.x2 + 0.01 && b.x1 <= a.x2 + 0.01 && a.y1 <= b.y2 + 0.01 && b.y1 <= a.y2 + 0.01;

await volaj("vyber_subor");
const { osoby } = await volaj("preved");
let stromov = 0, prekryte = 0, krizenia = 0, mimo = 0, najviac = 0, najdlhsie = 0;
for (const o of osoby) for (const smer of ["predkovia", "potomkovia"]) for (const generacii of [1, 2, 3, 5]) {
  const od = performance.now();
  const koren = await volaj(smer, { id: o.id, generacii });
  najdlhsie = Math.max(najdlhsie, performance.now() - od);
  const { boxy, ciary, w, h } = (smer === "predkovia" ? rozmiestniPredkov : rozmiestniPotomkov)(koren);
  stromov++;
  najviac = Math.max(najviac, boxy.length);
  mimo += boxy.filter((b) => b.x < 0 || b.y < 0 || b.x + BOX.w > w || b.y + BOX.h > h).length;
  boxy.forEach((a, i) => { for (const b of boxy.slice(i + 1)) if (a.x < b.x + BOX.w && b.x < a.x + BOX.w && a.y < b.y + BOX.h && b.y < a.y + BOX.h) prekryte++; });
  // čiary potomkov: rôzne zväzky sa nesmú dotknúť. U predkov sa otcova a matkina stretávajú zámerne.
  if (smer === "potomkovia") {
    const u = ciary.map(usecky);
    u.forEach((a, i) => { for (const b of u.slice(i + 1)) if (a.some((x) => b.some((y) => dotyk(x, y)))) { krizenia++; if (krizenia < 8) console.log(o.surname, o.given, generacii, ciary[i], '×', ciary[i + 1 + u.slice(i + 1).indexOf(b)]); } });
  }
}
jadro.stdin.end();
console.log({ osob: osoby.length, stromov, najviacBoxov: najviac, najdlhsieMs: Math.round(najdlhsie), prekryte, krizenia, mimo });
process.exitCode = prekryte + krizenia + mimo ? 1 : 0;
