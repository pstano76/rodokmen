// Skúška obrazoviek v prehliadači nad skutočným jadrom (bez Androidu).
//   cargo build -p rodokmen --example most
//   node skusky/obrazovky.mjs <most> <karelIV.rodz> <priečinok na snímky>
// Vzorka Karel IV v repozitári nie je. Potrebuje balík playwright-core a Google Chrome.
import { spawn, execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import { mkdtempSync, mkdirSync, readFileSync, copyFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const { chromium } = createRequire(join(process.cwd(), "x.js"))("playwright-core");
const WEB = join(dirname(fileURLToPath(import.meta.url)), "../web");
const [most, vzorka, snimky] = process.argv.slice(2);
// rovnaké obmedzenia, aké má okno v aplikácii
const CSP = JSON.parse(readFileSync(join(WEB, "../app/tauri.conf.json"))).app.security.csp;
mkdirSync(snimky, { recursive: true });

async function spusti(rozmer, subor = vzorka) {
  const tmp = mkdtempSync(join(tmpdir(), "rodokmen-ui-"));
  const jadro = spawn(most, [join(tmp, "app"), subor, join(tmp, "von.atavia")], { stdio: ["pipe", "pipe", "inherit"] });
  const cakaju = new Map();
  let n = 0;
  createInterface({ input: jadro.stdout }).on("line", (l) => { const { n, r } = JSON.parse(l); cakaju.get(n)(r); cakaju.delete(n); });
  const volaj = (prikaz, udaje) => new Promise((ok) => { cakaju.set(++n, ok); jadro.stdin.write(`${JSON.stringify({ n, prikaz, udaje: udaje ?? {} })}\n`); });
  const prehliadac = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  const s = await (await prehliadac.newContext({ viewport: rozmer, colorScheme: process.env.TMAVY ? "dark" : "light", hasTouch: true, locale: "sk", timezoneId: "Europe/Bratislava" })).newPage();
  s.setDefaultTimeout(7000);
  const chyby = [], dlazdice = [];
  s.on("pageerror", (e) => chyby.push(String(e)));
  s.on("console", (m) => m.type() === "error" && chyby.push(m.text()));
  await s.exposeFunction("__volaj", volaj);
  await s.addInitScript(() => {
    // na obrazovke sa nikdy nesmie objaviť prázdna hodnota z programu
    new MutationObserver((zmeny) => { for (const z of zmeny) for (const n of z.addedNodes) {
      const chod = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
      for (let t = n.nodeType === 3 ? n : chod.nextNode(); t; t = n.nodeType === 3 ? null : chod.nextNode()) if (/\b(undefined|null|NaN)\b|^(true|false)$|\[object/.test(t.data) && !t.parentElement?.closest("script, style, .licencie")) console.error(`cudzí text na obrazovke: ${t.data.slice(0, 80)}`);
    } }).observe(document, { childList: true, subtree: true });
    window.__TAURI__ = {
      core: {
        invoke: async (p, u) => { const r = await window.__volaj(p, u); if ("chyba" in r) throw r.chyba; if (p === "naviguj" || p === "otvor_odkaz") window.__otvorene = r.ok; return r.ok; },
        convertFileSrc: (c, protokol) => `http://app.test/${protokol ?? "media"}/${c}`,
      },
      app: { getVersion: async () => "skúška" },
    };
  });
  await s.route("http://app.test/**", async (r) => {
    const cesta = new URL(r.request().url()).pathname;
    if (cesta.startsWith("/media/")) {
      const [strom, id] = cesta.slice(7).split("/").map(Number);
      const { ok } = await volaj("obrazok", { strom, id });
      return r.fulfill(ok ? { contentType: "image/jpeg", body: Buffer.from(ok) } : { status: 404 });
    }
    if (cesta.startsWith("/mapa/")) {
      dlazdice.push(cesta.slice(6));
      return r.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><path fill="#e9efe4" stroke="#b9c7ad" d="M0 0h256v256H0z"/><path fill="none" stroke="#cfd8e6" stroke-width="9" d="M0 90Q128 40 256 150"/><text x="12" y="30" font-size="18" fill="#7d8c74">${cesta.slice(6)}</text></svg>` });
    }
    const f = join(WEB, cesta === "/" ? "index.html" : cesta);
    try {
      return await r.fulfill({ headers: { "Content-Security-Policy": CSP }, body: readFileSync(f), contentType: { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml", ".woff2": "font/woff2" }[extname(f)] ?? "text/plain" });
    } catch { return r.fulfill({ status: 404 }); }
  });
  await s.goto("http://app.test/");
  return { s, volaj, chyby, dlazdice, von: join(tmp, "von.atavia"), koniec: async () => { await prehliadac.close(); jadro.stdin.end(); } };
}

const tuk = (s, meno) => s.getByRole("button", { name: meno, exact: true }).filter({ visible: true }).first().click();
/** Ťuknutie vedľa výsuvného zoznamu ho zavrie. */
const zatvorZoznam = async (s) => {
  if (!(await s.locator("#clona").isVisible())) return;
  const { width, height } = s.viewportSize();
  await s.mouse.click(width - 8, height * 0.6);
  await s.locator("#clona").waitFor({ state: "hidden" });
};
/** Úkon z ponuky úprav osoby. */
const ukon = async (s, meno) => {
  await zatvorZoznam(s);
  if (meno === "Upraviť údaje") return tuk(s, "Upraviť osobu");
  await tuk(s, "Ponuka osoby");
  await s.locator("#okno").getByRole("button", { name: meno }).click();
};
/** Úkon z ponuky rodokmeňa. Na výšku je ponuka vo výsuvnom zozname. */
const vRodokmeni = async (s, meno, predTym) => {
  if (!(await s.locator("#ponuka").isVisible())) await tuk(s, "Zoznam osôb");
  await s.locator("#ponuka").click();
  await predTym?.();
  await s.locator("#okno").getByRole("button", { name: meno }).click();
};
const nadpis = (s) => s.locator("#karta .hlavicka h1");
const text = async (s, t) => s.getByText(t).filter({ visible: true }).first().waitFor({ timeout: 5000 });

async function telefon() {
  const { s, volaj, chyby, koniec } = await spusti({ width: 412, height: 892 });
  const foto = (m) => s.screenshot({ path: join(snimky, `telefon-${m}.png`) });
  await tuk(s, "Otvoriť súbor");
  await text(s, "305 osôb");
  // abeceda: skok na písmeno, ktoré ešte nie je vykreslené
  const pismena = await s.locator("#abeceda span").allTextContents();
  await s.locator("#abeceda span", { hasText: pismena.at(-1) }).last().click();
  assert.equal(await s.evaluate(() => { const r = document.querySelector("#osoby").getBoundingClientRect(); return [...document.querySelectorAll(".pismeno")].filter((e) => e.getBoundingClientRect().top <= r.top + 2).at(-1)?.textContent ?? ""; }).then((x) => pismena.includes(x)), true);
  await text(s, pismena.at(-1));
  await s.locator("#abeceda span", { hasText: "L" }).first().click();
  await foto("zoznam");
  await s.fill("#hladaj", "karel 1316");
  await text(s, "1 z 305 osôb");
  await s.locator(".osoba").first().click();
  await text(s, "Karel IV. Lucemburský");
  await ukon(s, "Pridať príbuzného");
  assert.equal(await s.getByRole("button", { name: /^(Otec|Matka)$/ }).count(), 0, "má oboch rodičov");
  await foto("koho-pridat");
  await tuk(s, "Zrušiť");
  await foto("karta");

  // úprava: poznámka a povolanie, ostatné ostane
  const karol = await volaj("karta", { id: 161 });
  await ukon(s, "Upraviť údaje");
  await foto("uprava");
  await s.getByLabel("Rodné priezvisko").fill("Václav");
  await s.getByLabel("Pridať udalosť").selectOption("education");
  await s.getByLabel("Vzdelanie", { exact: true }).last().fill("Paríž");
  // Späť pri rozpísanom formulári sa spýta
  await s.goBack();
  await text(s, "Zahodiť rozpísané zmeny?");
  await tuk(s, "Pokračovať v písaní");
  assert.equal(await s.getByLabel("Rodné priezvisko").inputValue(), "Václav");
  await tuk(s, "Uložiť");
  await text(s, "Rodné meno");
  await text(s, "Paríž");
  await foto("po-uprave");
  const po = await volaj("karta", { id: 161 });
  assert.equal(po.ok.events.length, karol.ok.events.length + 1);
  assert.deepEqual(po.ok.groups, karol.ok.groups);
  assert.equal(po.ok.media.length, 10);
  await s.locator("#ozvena button").click();
  await text(s, /^Vrátené/);
  assert.equal((await volaj("karta", { id: 161 })).ok.names.length, karol.ok.names.length);

  // dieťa: výber druhého rodiča, predvyplnené priezvisko podľa pohlavia
  await ukon(s, "Pridať príbuzného");
  await tuk(s, "Dieťa");
  await text(s, "Kto je druhý rodič?");
  await foto("druhy-rodic");
  await s.locator(".moznosti button").first().click();
  await s.getByLabel("Žena").check();
  assert.equal(await s.getByLabel("Priezvisko", { exact: true }).inputValue(), "Lucemburská");
  await tuk(s, "Uložiť"); // iba s priezviskom prejde, meno doplníme až potom
  await text(s, "306 osôb").catch(() => {});
  assert.equal((await volaj("stromy")).ok[0].osob, 306);
  assert.equal(await nadpis(s).textContent(), "Karel IV. Lucemburský");
  await s.locator("#ozvena button").click();
  await text(s, /^Vrátené/);

  // zlý dátum upozorní, nová osoba bez mena sa neuloží
  await ukon(s, "Pridať príbuzného");
  await tuk(s, "Partner");
  await s.getByLabel("Dátum", { exact: true }).first().fill("31.2.1350");
  await s.getByLabel("Dátum", { exact: true }).first().blur();
  await s.locator(".rada:not(:empty)").first().waitFor();
  await foto("zly-datum");
  await tuk(s, "Uložiť");
  await text(s, "Chýba meno");
  await tuk(s, "Rozumiem");
  // existujúca osoba
  await s.getByLabel("Z rodokmeňa").check();
  await s.getByLabel("Hľadať meno alebo rok", { exact: true }).last().fill("babenberska ida");
  await s.locator(".vyber").first().click();
  await foto("z-rodokmena");
  await tuk(s, "Uložiť");
  await s.locator("#karta .oddiel").getByText("Babenberská").first().waitFor();
  assert.equal((await volaj("stromy")).ok[0].osob, 305);

  // vzťah
  await s.getByRole("button", { name: "Upraviť vzťah a sobáš" }).last().click();
  await s.getByLabel("Dátum", { exact: true }).first().fill("1.5.1370");
  await foto("vztah");
  await tuk(s, "Uložiť");
  await text(s, "1.5.1370");

  // súbor a zálohy
  await vRodokmeni(s, /^Uložiť súbor/, () => foto("ponuka"));
  await text(s, "Súbor je uložený");
  assert.equal(await s.locator("#ozvena").textContent(), "Súbor je uložený");
  await vRodokmeni(s, /^Zálohy/);
  await foto("zalohy");
  await s.locator(".moznosti button").first().click();
  await tuk(s, "Obnoviť");
  await text(s, "Rodokmeň je obnovený zo zálohy");
  await s.waitForFunction(() => !document.querySelector("#karta").textContent.includes("1.5.1370"));

  // odstránenie osoby a krok späť
  await ukon(s, "Odstrániť osobu");
  await foto("odstranit-osobu");
  await tuk(s, "Odstrániť");
  await text(s, "304 osôb");
  await s.locator("#ozvena button").click();
  await text(s, "305 osôb");
  await s.locator("#osoby .osoba").first().click();
  await text(s, "Karel IV. Lucemburský");

  // nahradenie súborom „z počítača“: mobil má medzitým osobu navyše
  await ukon(s, "Pridať príbuzného");
  await tuk(s, "Partner");
  await s.getByLabel("Meno", { exact: true }).fill("Mobilná");
  await tuk(s, "Uložiť");
  await s.locator("#karta .oddiel").getByText("Mobilná").first().waitFor();
  const nahrad = async () => {
    await vRodokmeni(s, /^Nahradiť novším súborom/);
    await text(s, "V novom súbore nie sú: Mobilná.");
  };
  await nahrad();
  await foto("nahradit");
  await tuk(s, "Zrušiť");
  await s.locator("#karta .oddiel").getByText("Mobilná").first().waitFor();
  for (let i = 0; i < 50 && (await volaj("stromy")).ok.length > 1; i++) await s.waitForTimeout(50);
  await s.locator("#praca").waitFor({ state: "hidden" });
  assert.deepEqual((await volaj("stromy")).ok.map((x) => [x.id, x.osob]), [[1, 306]]);
  await nahrad();
  await tuk(s, "Nahradiť");
  await text(s, "Rodokmeň je nahradený novším");
  await text(s, "1 z 305 osôb");
  assert.deepEqual((await volaj("stromy")).ok.map((x) => [x.id, x.osob, x.neulozene]), [[1, 305, false]]);
  await s.locator("#osoby .osoba").first().click();
  await text(s, "1.5.1370"); // zmena, ktorá je v súbore

  // gestá Späť až na úvod
  await s.goBack();
  await text(s, "1 z 305 osôb");
  await s.goBack();
  // ten istý súbor cez úvod: ponúkne nahradenie, dajú sa nechať oba
  await tuk(s, "Otvoriť súbor");
  await text(s, "Nahradiť starší Karel IV.?");
  await foto("nahradit-uvod");
  await tuk(s, "Nechať oba");
  await s.goBack();
  await s.locator(".strom").nth(1).waitFor();
  await s.waitForTimeout(1300);
  await foto("uvod");
  await s.getByRole("button", { name: "Odstrániť Karel IV." }).first().click();
  await foto("odstranenie");
  await tuk(s, "Ponechať");
  assert.deepEqual(chyby, []);
  await koniec();
}

async function tablet() {
  const { s, chyby, koniec } = await spusti({ width: 1200, height: 750 });
  const foto = (m) => s.screenshot({ path: join(snimky, `tablet-${m}.png`) });
  await tuk(s, "Otvoriť súbor");
  await text(s, "Karel IV. Lucemburský");
  await s.waitForTimeout(400);
  await foto("karta");
  await ukon(s, "Upraviť údaje");
  await s.getByLabel("Meno", { exact: true }).fill("Skúška");
  await foto("uprava");
  await s.locator(".osoba").nth(2).click();
  await text(s, "Zahodiť rozpísané zmeny?");
  await tuk(s, "Zahodiť");
  await s.waitForFunction(() => document.querySelector("#karta .hlavicka h1")?.textContent.includes("Babenbersk"));
  await s.goBack(); // cez zavretý formulár späť na Karla
  await s.waitForFunction(() => document.querySelector("#karta .hlavicka h1")?.textContent.includes("Karel IV."));
  // osoba bez rodičov dostane otca
  await s.fill("#hladaj", "babenberska ida");
  await s.locator("#osoby .osoba").first().click();
  await s.waitForFunction(() => document.querySelector("#karta .hlavicka h1")?.textContent.startsWith("Ida"));
  await ukon(s, "Pridať príbuzného");
  await tuk(s, "Otec");
  await s.getByLabel("Meno", { exact: true }).fill("Skúšobný otec");
  await tuk(s, "Uložiť");
  await s.locator("#karta").getByText("Skúšobný otec").waitFor();
  await ukon(s, "Pridať príbuzného");
  await s.getByRole("button", { name: "Matka", exact: true }).waitFor();
  await tuk(s, "Zrušiť");
  await text(s, "1 z 306 osôb");
  await s.locator("#ponuka").click();
  await s.getByRole("button", { name: /^Krok späť/ }).click();
  await text(s, "1 z 305 osôb");
  await foto("po-kroku-spat");
  assert.deepEqual(chyby, []);
  await koniec();
}

async function fotky() {
  const { s, volaj, chyby, koniec } = await spusti({ width: 412, height: 892 });
  const foto = (m) => s.screenshot({ path: join(snimky, `fotky-${m}.png`) });
  await tuk(s, "Otvoriť súbor");
  await s.fill("#hladaj", "karel 1316");
  await s.locator("#osoby .osoba").first().click();
  await s.locator(".fotky").scrollIntoViewIfNeeded();
  assert.equal(await s.locator(".mriezka button").count(), 10);
  await s.waitForTimeout(500);
  await foto("mriezka");
  await s.locator(".mriezka button").first().click();
  await text(s, "1 z 10");
  const img = s.locator(".platno img");
  await img.waitFor();
  await foto("prehliadac");
  const sirka = async () => (await img.boundingBox()).width;
  // potiahnutie listuje, dvojťuknutie priblíži a priblížená fotka sa posúva, nelistuje
  const potiahni = async (x1, x2) => { await s.mouse.move(x1, 400); await s.mouse.down(); await s.mouse.move((x1 + x2) / 2, 402); await s.mouse.move(x2, 404); await s.mouse.up(); };
  await potiahni(330, 80);
  await text(s, "2 z 10");
  await img.waitFor();
  const pred = await sirka();
  await s.waitForTimeout(400);
  await s.mouse.dblclick(200, 400);
  assert.ok(await sirka() > pred * 1.5, "dvojťuknutie priblíži");
  await foto("priblizena");
  await potiahni(330, 80);
  await text(s, "2 z 10");
  await s.waitForTimeout(400);
  await s.mouse.dblclick(200, 400);
  assert.ok(Math.abs(await sirka() - pred) < 1, "druhé dvojťuknutie vráti");
  // dva prsty
  const cdp = await s.context().newCDPSession(s);
  const dotyk = (type, ...b) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: b.map(([x, y], id) => ({ x, y, id })) });
  await dotyk("touchStart", [180, 400], [230, 400]);
  await dotyk("touchMove", [130, 400], [280, 400]);
  await dotyk("touchMove", [80, 400], [330, 400]);
  await dotyk("touchEnd");
  assert.ok(await sirka() > pred * 3, "dva prsty priblížia");

  // portrét z prvej fotky
  await tuk(s, "Predošlá fotka");
  await img.waitFor();
  const portretPred = (await volaj("karta", { id: 161 })).ok.person.portrait;
  await tuk(s, "Ponuka fotky");
  await foto("ponuka");
  await s.getByRole("button", { name: /^Použiť ako portrét/ }).click();
  await s.locator(".ramik").waitFor();
  await s.mouse.move(206, 450);
  await s.mouse.wheel(0, -200);
  await foto("vyrez");
  await tuk(s, "Uložiť");
  await s.locator("#prehliadac").waitFor({ state: "hidden" });
  await s.waitForFunction((stary) => !document.querySelector(".hlavicka img").src.endsWith(`/${stary}`), portretPred);
  await s.waitForTimeout(400);
  await foto("novy-portret");
  const portret = (await volaj("karta", { id: 161 })).ok.person.portrait;
  const rozmer = await s.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); return [i.naturalWidth, i.naturalHeight]; }, `http://app.test/media/1/${portret}`);
  assert.ok(Math.abs(rozmer[1] / rozmer[0] - 4 / 3) < 0.01, `výrez 3 : 4, je ${rozmer}`);
  await s.locator("#ozvena button").click();
  await text(s, /^Vrátené/);

  // pridanie: veľká fotka na výšku sa zmenší, malé PNG ostane bez zmeny
  const vyrob = (w, h, typ) => s.evaluate(([w, h, typ]) => {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"); g.fillStyle = "#357"; g.fillRect(0, 0, w, h); g.fillStyle = "#fc6"; g.fillRect(0, 0, w / 2, h / 2);
    return c.toDataURL(typ, 0.9).split(",")[1];
  }, [w, h, typ]);
  const velka = Buffer.from(await vyrob(3000, 4000, "image/jpeg"), "base64");
  const mala = Buffer.from(await vyrob(300, 200, "image/png"), "base64");
  const vstup = s.locator('.fotky input[type="file"][multiple]');
  assert.equal(await s.locator('.fotky input[capture="environment"]').count(), 1);
  await vstup.setInputFiles([
    { name: "a.jpg", mimeType: "image/jpeg", buffer: velka }, { name: "b.png", mimeType: "image/png", buffer: mala }]);
  await text(s, "Pridať fotky: 2");
  await s.getByLabel("Popis").first().fill("Rodný list");
  await s.getByLabel("Rok").first().fill("1920");
  await s.getByLabel("Dokument").first().check();
  await foto("pridanie");
  await s.goBack(); // aj samotný výber je rozpísaná práca
  await text(s, "Zahodiť rozpísané zmeny?");
  await tuk(s, "Pokračovať v písaní");
  await tuk(s, "Uložiť");
  await s.waitForFunction(() => document.querySelectorAll(".mriezka button").length === 12);
  const nove = (await volaj("karta", { id: 161 })).ok.media.slice(-2);
  assert.deepEqual(nove.map((m) => [m.kind, m.title, m.year, m.file_type]), [["document", "Rodný list", "1920", "jpg"], ["photo", "Fotka", "", "png"]]);
  assert.deepEqual(Buffer.from((await volaj("obrazok", { strom: 1, id: nove[1].id })).ok), mala);
  const m = await s.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); return [i.naturalWidth, i.naturalHeight]; }, `http://app.test/media/1/${nove[0].id}`);
  assert.deepEqual(m, [1875, 2500]);

  // popis a odstránenie
  await s.locator(".mriezka button").nth(11).click();
  await tuk(s, "Ponuka fotky");
  await s.getByRole("button", { name: "Upraviť popis" }).click();
  await s.getByLabel("Názov").fill("Dom");
  await tuk(s, "Uložiť");
  await s.locator('.mriezka button[aria-label="Dom"]').click();
  await tuk(s, "Ponuka fotky");
  await s.getByRole("button", { name: /^Odstrániť z rodokmeňa/ }).click();
  await s.waitForFunction(() => document.querySelectorAll(".mriezka button").length === 11);
  assert.equal(await s.locator("#prehliadac").isVisible(), false);
  // nečitateľný súbor sa odmietne
  await vstup.setInputFiles([{ name: "c.jpg", mimeType: "image/jpeg", buffer: Buffer.from("nie je obrázok") }]);
  await text(s, /Obrázok sa nedá prečítať/);
  await tuk(s, "Rozumiem");
  // portrét preč a gesto Späť zatvorí len fotku
  // odobratý portrét ostane medzi fotkami, dá sa vrátiť výberom a celé je to jeden krok
  const mal = (await volaj("karta", { id: 161 })).ok.person.portrait;
  await tuk(s, "Portrét");
  await foto("vyber-portretu");
  assert.equal(await s.locator('.portrety [aria-pressed="true"]').count(), 1);
  await tuk(s, "Bez portrétu");
  await s.waitForFunction(() => !document.querySelector(".hlavicka img"));
  assert.equal(await s.locator(".mriezka button").count(), 12);
  await tuk(s, "Vybrať portrét");
  await foto("bez-portretu");
  await tuk(s, "Použiť tento portrét");
  await s.locator(".hlavicka img").waitFor();
  assert.equal((await volaj("karta", { id: 161 })).ok.person.portrait, mal);
  await tuk(s, "Portrét");
  await tuk(s, "Bez portrétu");
  await s.waitForFunction(() => !document.querySelector(".hlavicka img"));
  await s.locator("#ozvena button").click();
  await s.locator(".hlavicka img").waitFor();
  assert.equal(await s.locator(".mriezka button").count(), 12);
  await s.locator(".mriezka button").first().click();
  await text(s, "1 z 12");
  await s.goBack();
  await s.locator("#prehliadac").waitFor({ state: "hidden" });
  assert.equal(await nadpis(s).textContent(), "Karel IV. Lucemburský");
  await s.goBack();
  await text(s, "1 z 305 osôb");
  assert.deepEqual(chyby, []);
  await koniec();
}

async function strom() {
  const { s, volaj, chyby, koniec } = await spusti({ width: 412, height: 892 });
  const foto = (m) => s.screenshot({ path: join(snimky, `strom-${m}.png`) });
  const boxy = s.locator(".predok");
  const hlavny = () => s.locator(".predok[data-hlavny] b").textContent();
  const vlavo = () => s.evaluate(() => [...document.querySelectorAll(".predok")].filter((e) => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight; }).length);
  await tuk(s, "Otvoriť súbor");
  await s.fill("#hladaj", "karel 1316");
  await s.locator("#osoby .osoba").first().click();
  await tuk(s, "Strom");
  await text(s, "3 generácie");
  assert.equal(await boxy.count(), 7);
  assert.equal(await vlavo(), 0, "tri generácie sa zmestia na telefón");
  await s.waitForTimeout(400);
  await foto("tri");
  // otec vľavo, matka vpravo, spolu nad dieťaťom
  const poloha = async (m) => s.locator(".predok", { hasText: m }).first().boundingBox();
  const [ja, otec, matka] = [await poloha("Karel IV."), await poloha("Jan Lucembursk"), await poloha("Eliška")];
  assert.ok(otec.x < ja.x && ja.x < matka.x && otec.y < ja.y);
  // ťuknutie na otca, potom gesto Späť
  await s.locator(".predok", { hasText: "Jan Lucembursk" }).first().click();
  await s.waitForFunction(() => document.querySelector(".predok[data-hlavny] b")?.textContent === "Jan Lucemburský");
  await s.goBack();
  await s.waitForFunction(() => document.querySelector(".predok[data-hlavny] b")?.textContent === "Karel IV. Lucemburský");
  // viac generácií: sedí počet s jadrom, dá sa oddialiť na celý strom
  await tuk(s, "Viac generácií");
  await tuk(s, "Viac generácií");
  await text(s, "5 generácií");
  const spocitaj = (o) => (o ? 1 + spocitaj(o.otec) + spocitaj(o.matka) : 0);
  const { ok } = await volaj("predkovia", { id: 161, generacii: 4 });
  await s.waitForFunction((n) => document.querySelectorAll(".predok").length === n, spocitaj(ok));
  console.log("  predkov Karla v 5 generáciách:", spocitaj(ok));
  assert.ok(await vlavo() > 0);
  const kde = await poloha("Karel IV.");
  assert.ok(kde.x > 0 && kde.x + kde.width < 412, "osoba je po otvorení vidieť");
  await s.waitForTimeout(400);
  await foto("pat");
  await s.mouse.move(206, 500);
  for (let i = 0; i < 12; i++) await s.mouse.wheel(0, 200);
  assert.equal(await vlavo(), 0, "oddialený strom je celý");
  await foto("oddialeny");
  // potiahnutie nie je ťuknutie
  await s.mouse.move(206, 300); await s.mouse.down(); await s.mouse.move(120, 320); await s.mouse.up();
  assert.equal(await hlavny(), "Karel IV. Lucemburský");
  // osoba dole otvorí kartu a Späť vráti strom
  await s.locator(".predok[data-hlavny]").click();
  await s.locator("#strom").waitFor({ state: "hidden" });
  await s.getByRole("button", { name: "Upraviť osobu" }).waitFor();
  await s.goBack();
  await s.locator(".predok[data-hlavny]").waitFor();
  await s.goBack();
  await s.locator("#strom").waitFor({ state: "hidden" });
  assert.equal(await nadpis(s).textContent(), "Karel IV. Lucemburský");
  // potomkovia: prepnutie nepridá krok do histórie
  await tuk(s, "Strom");
  await s.getByLabel("Potomkovia").check();
  await text(s, "3 generácie");
  const deti = (o) => o.zvazky.flatMap((z) => z.deti);
  const spolu = (o) => 1 + deti(o).reduce((n, d) => n + spolu(d), 0);
  const partnerov = (o) => o.zvazky.filter((z) => z.partner).length + deti(o).reduce((n, d) => n + partnerov(d), 0);
  const pot = (await volaj("potomkovia", { id: 161, generacii: 2 })).ok;
  await s.waitForFunction((n) => document.querySelectorAll(".predok").length === n, spolu(pot) + partnerov(pot));
  console.log("  potomkov Karla s ním v 3 generáciách:", spolu(pot), "detí:", deti(pot).length, "partnerov:", partnerov(pot));
  const ja2 = await s.locator(".predok[data-hlavny]").boundingBox();
  assert.ok(ja2.x > 0 && ja2.x + ja2.width < 412 && ja2.y < 400, "osoba je hore a vidieť ju");
  // nič sa neprekrýva
  assert.equal(await s.evaluate(() => {
    const r = [...document.querySelectorAll(".predok")].map((e) => e.getBoundingClientRect());
    return r.reduce((n, a, i) => n + r.slice(i + 1).filter((b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1).length, 0);
  }), 0);
  await s.waitForTimeout(400);
  await foto("potomkovia");
  await tuk(s, "Menej generácií");
  await s.waitForFunction((n) => document.querySelectorAll(".predok").length === n, 1 + 4 + deti(pot).length);
  await s.mouse.move(206, 500);
  for (let i = 0; i < 14; i++) await s.mouse.wheel(0, 200);
  assert.equal(await vlavo(), 0, "oddialení potomkovia sú celí");
  await foto("potomkovia-oddialeni");
  await tuk(s, "Viac generácií");
  await s.locator(".predok.partner", { hasText: "Blanka" }).first().click();
  await s.waitForFunction(() => document.querySelector(".predok[data-hlavny] b")?.textContent.startsWith("Blanka"));
  await foto("blanka");
  await s.goBack();
  await s.waitForFunction(() => document.querySelector(".predok[data-hlavny] b")?.textContent.startsWith("Karel IV."));
  assert.ok(await s.getByLabel("Potomkovia").isChecked());
  await s.getByLabel("Predkovia").check();
  await s.waitForFunction(() => !document.querySelector(".predok.partner"));
  await s.goBack();
  await s.locator("#strom").waitFor({ state: "hidden" });
  // osoba bez rodičov
  await s.goBack();
  await s.fill("#hladaj", "babenberska ida");
  await s.locator("#osoby .osoba").first().click();
  await tuk(s, "Strom");
  await text(s, /Rodičia nie sú zapísaní/);
  await foto("bez-rodicov");
  assert.deepEqual(chyby, []);
  await koniec();

  const t = await spusti({ width: 1200, height: 750 });
  await tuk(t.s, "Otvoriť súbor");
  await text(t.s, "Karel IV. Lucemburský");
  await tuk(t.s, "Strom");
  await text(t.s, "4 generácie");
  await t.s.waitForTimeout(400);
  await t.s.screenshot({ path: join(snimky, "strom-tablet.png") });
  assert.equal(await t.s.evaluate(() => [...document.querySelectorAll(".predok")].filter((e) => e.getBoundingClientRect().top < 56).length), 0, "štyri generácie sú na tablete celé");
  await t.s.getByLabel("Potomkovia").check();
  await t.s.locator(".predok.partner").first().waitFor();
  await t.s.waitForTimeout(400);
  await t.s.screenshot({ path: join(snimky, "strom-tablet-potomkovia.png") });
  assert.deepEqual(t.chyby, []);
  await t.koniec();
}

async function upravy() {
  const { s, volaj, chyby, koniec } = await spusti({ width: 412, height: 892 });
  const foto = (m) => s.screenshot({ path: join(snimky, `upravy-${m}.png`) });
  const karta = async (id) => (await volaj("karta", { id })).ok;
  const cas = (d) => s.locator("section.policka", { has: s.getByRole("heading", { name: d, exact: true }) });
  await tuk(s, "Otvoriť súbor");
  await text(s, "305 osôb");

  // formulár uložený bez zmeny nesmie u nikoho nič stratiť
  const vysledok = await s.evaluate(async () => {
    const cisti = (k) => {
      const { created_at, changed_at, notes, events, ...x } = structuredClone(k);
      return JSON.stringify({ ...x, notes: notes.map((n) => [n.kind, n.text.trimEnd()]), events: events.map(({ primary, ...u }) => u) });
    };
    const rozdiely = [];
    let n = 0;
    for (const o of [...osoby]) {
      const pred = await invoke("karta", { id: o.id });
      if (pred.locked) continue;
      const u = kartaNaZapis(pred);
      poliaOsoby(u, undefined, await doFormulara(pred));
      await invoke("uprav_osobu", { id: o.id, udaje: u });
      const po = await invoke("karta", { id: o.id });
      if (cisti(pred) !== cisti(po)) rozdiely.push([o.meno, cisti(pred), cisti(po)]);
      n++;
    }
    return { n, rozdiely };
  });
  console.log("  osôb uložených formulárom bez zmeny:", vysledok.n, "rozdielov:", vysledok.rozdiely.length);
  assert.equal(vysledok.n, 305);
  assert.deepEqual(vysledok.rozdiely.slice(0, 2), []);

  await s.fill("#hladaj", "karel 1316");
  await s.locator("#osoby .osoba").first().click();
  await text(s, "Karel IV. Lucemburský");
  // rodičia a súrodenci sú dva oddiely
  const nadpisy = await s.locator("#karta .oddiel h2").allTextContents();
  assert.equal(nadpisy[0], "Rodičia");
  assert.equal(nadpisy[1], "Súrodenci");
  assert.equal(await s.locator("#karta .oddiel").first().locator(".osoba").count(), 2);
  await foto("karta");

  await ukon(s, "Upraviť údaje");
  await s.getByLabel("Pridať meno").selectOption("Nickname");
  await s.getByLabel("Prezývka", { exact: true }).fill("Otec vlasti");
  await cas("Narodenie").getByText("Podrobnosti a overenie").click();
  await s.getByLabel("Pôrodná baba").fill("Anna");
  await cas("Narodenie").getByLabel("Treba overiť", { exact: true }).check();
  await cas("Narodenie").getByLabel("Čo treba overiť").fill("hodina");
  await s.getByLabel("Pridať udalosť").selectOption("confirmation");
  const birmovka = s.locator(".udalost", { has: s.getByRole("heading", { name: "Birmovka" }) });
  await birmovka.getByText("Podrobnosti a overenie").click();
  await birmovka.getByLabel("Krstný rodič").fill("Prvý");
  await tuk(s, "Ďalší krstný rodič");
  await birmovka.getByLabel("Krstný rodič").nth(1).fill("Druhý");
  await birmovka.scrollIntoViewIfNeeded();
  await foto("podrobnosti");
  await s.getByLabel("Pridať údaj").selectOption("email");
  await s.getByLabel("E-mail").fill("karel@priklad.sk");
  await s.getByLabel("Matriky").fill("Praha 1316");
  await tuk(s, "Vytvoriť novú skupinu");
  await s.getByLabel("Názov skupiny").fill("Panovníci");
  await tuk(s, "Vytvoriť");
  await s.getByLabel("Panovníci").waitFor();
  assert.ok(await s.getByLabel("Panovníci").isChecked());
  await foto("skupiny");
  await tuk(s, "Uložiť");
  await text(s, "Otec vlasti");
  let k = await karta(161);
  assert.ok(k.names.some((m) => m.kind === "Nickname" && m.given === "Otec vlasti"));
  const nar = k.events.find((e) => e.kind === "birth");
  assert.deepEqual([nar.unverified, nar.verify_note, nar.details.map((d) => d.value)], [true, "hodina", ["Anna"]]);
  assert.deepEqual(k.events.find((e) => e.kind === "confirmation").details.map((d) => d.value), ["Prvý", "Druhý"]);
  assert.ok(k.attributes.some((a) => a.kind === "email") && k.notes.some((n) => n.kind === "registry" && n.text === "Praha 1316") && k.groups.includes("Panovníci"));
  // odobratie
  await ukon(s, "Upraviť údaje");
  await tuk(s, "Odstrániť: Birmovka");
  await tuk(s, "Odstrániť: Prezývka");
  await tuk(s, "Uložiť");
  await s.waitForFunction(() => !document.querySelector("#karta").textContent.includes("Otec vlasti"));
  k = await karta(161);
  assert.ok(!k.events.some((e) => e.kind === "confirmation"));

  // ceruzka pri časti otvorí formulár rovno na nej a po uložení ostane karta na mieste
  await s.locator(".casti").getByRole("button", { name: "Poznámky" }).click();
  await s.waitForTimeout(900);
  const bolo0 = await s.evaluate(() => document.querySelector("#karta").scrollTop);
  await foto("ceruzky");
  await tuk(s, "Upraviť: Poznámky");
  await s.locator("#formular").waitFor();
  await s.waitForTimeout(200);
  const kde = await s.locator("#formular h2", { hasText: "Poznámky" }).boundingBox();
  assert.ok(kde.y > 40 && kde.y < 160, `nadpis je hore: ${kde.y}`);
  await s.getByLabel("Matriky").fill("Praha 1316, kniha A");
  await tuk(s, "Uložiť");
  await text(s, /kniha A/);
  assert.ok(Math.abs(await s.evaluate(() => document.querySelector("#karta").scrollTop) - bolo0) < 80);
  await s.locator("#karta").getByRole("button", { name: "Pridať súrodenca" }).click();
  await text(s, "Koho pridať?");
  await tuk(s, "Zrušiť");
  await tuk(s, "Upraviť: Rodičia");
  await text(s, "Ktorú väzbu zmeniť?");
  await tuk(s, "Zrušiť");

  // svedok pri sobáši
  await tuk(s, "Upraviť vzťah a sobáš");
  await cas("Sobáš").getByText("Podrobnosti a overenie").click().catch(() => {});
  await s.getByLabel("Svedok").first().fill("Svedok Skúšobný");
  await tuk(s, "Uložiť");
  await text(s, /Svedok Skúšobný/);

  // súrodenec a nevlastný súrodenec
  const bolo = k.parents[0].siblings.length, bolo2 = k.parents[0].paternal_half_siblings.length;
  await ukon(s, "Pridať príbuzného");
  await tuk(s, "Súrodenec");
  await s.getByLabel("Meno", { exact: true }).fill("Brat");
  await tuk(s, "Uložiť");
  await s.locator("#karta").getByText("Brat", { exact: false }).first().waitFor();
  await ukon(s, "Pridať príbuzného");
  await tuk(s, "Nevlastný súrodenec");
  await s.locator(".moznosti button").first().click();
  await s.getByLabel("Meno", { exact: true }).fill("Polobrat");
  await tuk(s, "Uložiť");
  await s.locator("#karta").getByText("Polobrat").first().waitFor();
  k = await karta(161);
  assert.deepEqual([k.parents[0].siblings.length, k.parents[0].paternal_half_siblings.length], [bolo + 1, bolo2 + 1]);

  // väzby: adoptívny otec, odpojenie matky
  await tuk(s, "Ponuka osoby");
  await foto("ukony");
  await s.getByRole("button", { name: /^Rodinné väzby/ }).click();
  await foto("vazby");
  await s.locator(".moznosti button").first().click();
  await foto("druh-rodica");
  await tuk(s, "Adoptívny rodič");
  await text(s, /otec, adopcia/);
  await s.locator("#ozvena button").click();
  await text(s, /^Vrátené/);
  await ukon(s, /^Rodinné väzby/);
  await s.locator(".moznosti button").nth(1).click();
  await s.getByRole("button", { name: /^Odpojiť/ }).first().click();
  await s.waitForFunction(() => document.querySelectorAll("#karta .oddiel")[0].querySelectorAll(".osoba").length === 1);
  assert.equal((await karta(161)).parents.find((r) => r.relation === "birth").mother, null);
  await s.locator("#ozvena button").click();
  await text(s, /^Vrátené/);

  // zámok: poloha na karte ostane, úpravy zmiznú
  await tuk(s, "Život");
  await s.waitForTimeout(800);
  const poloha = await s.evaluate(() => document.querySelector("#karta").scrollTop);
  assert.ok(poloha > 200);
  await tuk(s, "Odomknutá osoba, zamknúť");
  await s.getByRole("button", { name: "Osoba je zamknutá" }).waitFor();
  assert.ok(Math.abs(await s.evaluate(() => document.querySelector("#karta").scrollTop) - poloha) < 60);
  assert.equal(await s.getByRole("button", { name: "Upraviť osobu" }).count(), 0);
  await s.waitForTimeout(300);
  await foto("zamknuta");
  // ťuknutie na zámok neodomkne, len poradí; odomyká sa v ponuke
  assert.equal(await s.locator(".pero").count(), 0);
  await tuk(s, "Osoba je zamknutá");
  await text(s, /Odomkneš ju v ponuke/);
  assert.equal((await karta(161)).locked, true);
  await tuk(s, "Ponuka osoby");
  await foto("ponuka-zamknutej");
  await s.getByRole("button", { name: /^Odomknúť osobu/ }).click();
  await s.getByRole("button", { name: "Upraviť osobu" }).waitFor();

  // osoba bez väzby
  const osob = (await volaj("stromy")).ok[0].osob;
  await s.goBack();
  await s.locator("#ponuka").click();
  await s.getByRole("button", { name: /^Pridať osobu bez väzby/ }).click();
  await s.getByLabel("Priezvisko", { exact: true }).fill("Samostatná");
  await tuk(s, "Uložiť");
  await s.waitForFunction(() => document.querySelector("#karta h1")?.textContent.includes("Samostatná"));
  assert.equal((await volaj("stromy")).ok[0].osob, osob + 1);
  assert.deepEqual(chyby, []);
  await koniec();
}

async function filtre() {
  const { s, volaj, chyby, koniec } = await spusti({ width: 412, height: 892 });
  const foto = (m) => s.screenshot({ path: join(snimky, `filtre-${m}.png`) });
  await tuk(s, "Otvoriť súbor");
  await text(s, "305 osôb");
  // očakávané počty sa rátajú nezávisle z kariet
  const vsetci = await s.evaluate(() => osoby.map((o) => o.id));
  const karty = [];
  for (const id of vsetci) karty.push((await volaj("karta", { id })).ok);
  const vlastni = (k) => k.parents.find((r) => r.relation === "birth") ?? k.parents[0];
  const cakane = {
    zeny: karty.filter((k) => k.person.sex === "Female").length,
    bezRodicov: karty.filter((k) => !vlastni(k)?.father && !vlastni(k)?.mother).length,
    fotka: karty.filter((k) => !k.person.portrait && !k.media.some((m) => m.kind === "photo")).length,
    praha: karty.filter((k) => [...k.events, ...k.unions.flatMap((z) => z.events)].some((e) => /praha/i.test(e.place))).length,
  };
  console.log("  filtre Karel IV:", JSON.stringify(cakane));
  await tuk(s, "Filtre");
  await s.getByLabel("Ženy").check();
  await text(s, `Vyhovuje ${cakane.zeny} z 305 osôb`);
  await foto("okno");
  await tuk(s, "Ukázať");
  await text(s, `${cakane.zeny} z 305 osôb`);
  await foto("zoznam");
  await s.getByRole("button", { name: "Zrušiť filter Ženy" }).click();
  await text(s, "305 osôb");
  for (const [co, n] of [["rodicia", cakane.bezRodicov], ["fotka", cakane.fotka]]) {
    await tuk(s, "Filtre");
    await s.getByLabel("Čo treba doplniť").selectOption(co);
    await text(s, `Vyhovuje ${n} z 305 osôb`);
    await tuk(s, "Ukázať");
    await text(s, `${n} z 305 osôb`);
  }
  await tuk(s, "Filtre");
  await tuk(s, "Zrušiť filtre");
  await tuk(s, "Filtre");
  await s.getByLabel(/^Miesto/).fill("Praha");
  await text(s, `Vyhovuje ${cakane.praha} z 305 osôb`);
  await s.getByLabel("Narodení od roku").fill("1300");
  await s.getByLabel("Narodení do roku").fill("1320");
  await tuk(s, "Ukázať");
  await s.locator(".stitok").nth(2).waitFor();
  await foto("stitky");
  assert.ok(await s.locator("#osoby").getByText("Karel IV.").count() > 0);
  // filter prežije kartu aj návrat
  await s.locator("#osoby .osoba").first().click();
  await ukon(s, "Upraviť údaje");
  await s.goBack();
  await s.goBack();
  assert.equal(await s.locator(".stitok").count(), 3);
  assert.deepEqual(chyby, []);
  await koniec();
}

async function nastavenia() {
  const { s, volaj, chyby, koniec } = await spusti({ width: 412, height: 892 });
  const foto = (m) => s.screenshot({ path: join(snimky, `nastavenia-${m}.png`) });
  await tuk(s, "Nastavenia");
  await text(s, "Rodokmeň skúška");
  assert.equal(await s.getByText("Tento rodokmeň").count(), 0);
  await s.goBack();
  await s.locator("#nastavenia").waitFor({ state: "hidden" });
  await tuk(s, "Otvoriť súbor");
  await text(s, "305 osôb");
  // úvodná osoba z karty
  await s.fill("#hladaj", "babenberska ida");
  await s.locator("#osoby .osoba").first().click();
  await tuk(s, "Ponuka osoby");
  await s.getByRole("button", { name: /^Nastaviť ako úvodnú osobu/ }).click();
  await s.locator(".uvodna").waitFor();
  await s.goBack();
  await s.locator("#ponuka").click();
  await foto("ponuka");
  await s.getByRole("button", { name: /^Nastavenia/ }).click();
  await text(s, /^Babenberská Ida$/);
  await tuk(s, "Zmeniť: Názov");
  await s.getByLabel("Názov", { exact: true }).fill("Lucemburkovci");
  await tuk(s, "Uložiť");
  await text(s, "Lucemburkovci");
  await tuk(s, "Zmeniť: Údaj 1");
  await s.getByLabel("Názov", { exact: true }).fill("Prezývka domu");
  await tuk(s, "Uložiť");
  await text(s, /^Prezývka domu$/);
  await foto("hore");
  // zamknúť všetky, odomknúť jednu, odomknúť všetky
  await tuk(s, "Zamknúť všetky");
  await text(s, /^Zamknutých 305 z 305/);
  await foto("zamknute");
  assert.equal((await volaj("karta", { id: 161 })).ok.locked, true);
  assert.equal((await volaj("skupiny")).ok.length, 7);
  await tuk(s, "Odomknúť všetky");
  await text(s, /^Zamknutých 0 z 305/);
  await s.getByLabel("Tmavé").check();
  assert.equal(await s.evaluate(() => getComputedStyle(document.body).backgroundColor), "rgb(24, 19, 21)");
  await s.getByLabel("Naposledy otvorený").check();
  await s.getByLabel("Najväčšia").check();
  await foto("velke");
  await s.locator("#nastavenia").getByText("Čo je nové").scrollIntoViewIfNeeded();
  await foto("dole");
  await s.goBack();
  await text(s, "1 z 305 osôb");
  await foto("velky-zoznam");
  // písmená sedia aj pri zväčšení
  await s.fill("#hladaj", "");
  await s.locator("#abeceda span", { hasText: "S" }).first().click();
  assert.equal(await s.evaluate(() => { const r = document.querySelector("#osoby").getBoundingClientRect(); return [...document.querySelectorAll(".pismeno")].filter((e) => e.getBoundingClientRect().top <= r.top + 4).at(-1).textContent; }), "S");
  // po novom spustení: rovno rodokmeň na úvodnej osobe, aj na telefóne
  await s.goto("http://app.test/");
  await s.waitForFunction(() => document.querySelector("#karta .hlavicka h1")?.textContent.startsWith("Ida"));
  assert.equal(await s.evaluate(() => document.documentElement.dataset.tema), "tmava");
  await foto("velka-karta");
  await ukon(s, "Upraviť údaje");
  await s.getByLabel("Pridať údaj").selectOption({ label: "Prezývka domu" });
  await foto("velky-formular");
  await s.goBack();
  if (await s.getByText("Zahodiť rozpísané zmeny?").count()) await tuk(s, "Zahodiť");
  await s.locator(".hlavicka").waitFor();
  await tuk(s, "Ponuka osoby");
  await s.getByRole("button", { name: /^Zrušiť úvodnú osobu/ }).click();
  await s.locator(".uvodna").waitFor({ state: "detached" });
  assert.equal((await volaj("otvor", { id: 1, heslo: null })).ok.uvodna, null);
  assert.deepEqual(chyby, []);
  await koniec();
}

async function karta() {
  for (const [meno, rozmer] of [["telefon", { width: 360, height: 780 }], ["tablet-vyska", { width: 800, height: 1280 }]]) {
    const { s, chyby, koniec } = await spusti(rozmer);
    const foto = (m) => s.screenshot({ path: join(snimky, `karta-${meno}-${m}.png`) });
    await tuk(s, "Otvoriť súbor");
    await s.fill("#hladaj", "karel 1316");
    await s.locator("#osoby .osoba").first().click();
    await nadpis(s).waitFor();
    await foto("hore");
    assert.equal(await s.locator(".casti [aria-current]").count(), 0, "hore nie je zvýraznené nič");
    assert.ok(await s.evaluate(() => { const l = document.querySelector("#karta .lista"); return l.scrollWidth <= l.clientWidth + 1; }), "ikony sa zmestia");
    // skok na každú časť: jej nadpis je hneď pod hlavičkou, okrem konca karty
    const casti = await s.locator(".casti button").allTextContents();
    assert.deepEqual(casti, ["Rodičia", "Súrodenci", "Partneri a deti", "Život", "Údaje", "Poznámky", "Pramene", "Fotky"].filter((c) => casti.includes(c)));
    assert.ok(casti.length >= 6);
    for (const c of casti) {
      await s.locator(".casti").getByRole("button", { name: c }).click();
      await s.waitForTimeout(900);
      const [odstup, koniecKarty] = await s.evaluate((c) => {
        const k = document.querySelector("#karta");
        return [document.querySelector(`[data-skok="${c}"]`).getBoundingClientRect().top - document.querySelector(".hlava").getBoundingClientRect().bottom, k.scrollTop + k.clientHeight >= k.scrollHeight - 2];
      }, c);
      assert.ok(Math.abs(odstup) < 3 || koniecKarty, `${c}: ${odstup}`);
      assert.equal(await s.locator(".casti [aria-current]").textContent(), c);
    }
    await foto("fotky");
    // panel: ťuknutie mimo, Späť, výber osoby
    const panel = s.locator("#zoznam");
    await tuk(s, "Zoznam osôb");
    await s.fill("#hladaj", "");
    await s.waitForTimeout(300);
    await foto("panel");
    await s.mouse.click(rozmer.width - 10, 400);
    await panel.waitFor({ state: "hidden" });
    await tuk(s, "Zoznam osôb");
    await s.locator("#osoby .osoba[aria-current]").waitFor();
    assert.equal(await s.locator("#osoby .osoba[aria-current] b").textContent(), "Lucemburský Karel IV.");
    await s.goBack();
    await panel.waitFor({ state: "hidden" });
    assert.equal(await nadpis(s).textContent(), "Karel IV. Lucemburský");
    await tuk(s, "Zoznam osôb");
    await s.locator("#osoby .osoba", { hasText: "Lucemburský Jan" }).first().click();
    await panel.waitFor({ state: "hidden" });
    await s.waitForFunction(() => !document.querySelector("#karta h1").textContent.includes("Karel IV."));
    await s.goBack();
    await s.waitForFunction(() => document.querySelector("#karta h1").textContent.includes("Karel IV."));
    // nastavenia z panela a späť
    await tuk(s, "Zoznam osôb");
    await s.locator("#ponuka").click();
    await s.getByRole("button", { name: /^Nastavenia/ }).click();
    await text(s, "Zámok osôb");
    await s.goBack();
    await s.locator("#nastavenia").waitFor({ state: "hidden" });
    await nadpis(s).waitFor();
    assert.equal(await panel.isVisible(), false);
    // ponuka sa zatvorí ťuknutím mimo, okno s textom nie
    await tuk(s, "Ponuka osoby");
    await foto("ponuka");
    await s.mouse.click(5, 5);
    await s.locator("#okno").waitFor({ state: "hidden" });
    // krok späť z ponuky vo výsuvnom zozname zoznam nechá otvorený
    await tuk(s, "Zoznam osôb");
    await s.locator("#ponuka").click();
    await s.locator("#okno .moznosti").waitFor();
    await s.mouse.click(5, 5);
    await s.locator("#okno").waitFor({ state: "hidden" });
    assert.ok(await panel.isVisible());
    await s.goBack();
    await s.goBack();
    await s.locator("#hladaj").waitFor();
    assert.equal(await nadpis(s).isVisible(), false);
    assert.deepEqual(chyby, []);
    await koniec();
  }
}

async function prehlady() {
  const dnes = (() => { const [year, month, day] = new Date().toLocaleDateString("sv", { timeZone: "Europe/Bratislava" }).split("-").map(Number); return { year, month, day }; })(); // pásmo ako v prehliadači
  for (const [meno, rozmer] of [["telefon", { width: 412, height: 892 }], ["tablet", { width: 1200, height: 750 }]]) {
    const { s, volaj, chyby, koniec } = await spusti(rozmer);
    const foto = (m) => s.screenshot({ path: join(snimky, `prehlady-${meno}-${m}.png`) });
    await tuk(s, "Otvoriť súbor");
    await text(s, "305 osôb");
    await s.locator("#prehlady").click();
    const v = (await volaj("vyrocia", { dnes, dni: 30 })).ok;
    console.log("  výročí za 30 dní:", v.length, "okrúhlych:", v.filter((x) => x.round).length);
    await s.waitForFunction((n) => document.querySelectorAll(".vyrocie").length === n, v.length);
    await foto("vyrocia");
    await s.getByLabel("Okrúhle").check();
    await s.waitForFunction((n) => document.querySelectorAll(".vyrocie").length === n, v.filter((x) => x.round).length);
    // meno otvorí kartu, Späť vráti výročia
    const kto = await s.locator(".meno-odkaz").first().textContent();
    await s.locator(".meno-odkaz").first().click();
    await s.waitForFunction((m) => document.querySelector("#karta h1")?.textContent.includes(m), kto);
    await s.goBack();
    await s.locator(".vyrocie").first().waitFor();
    // štatistika
    await tuk(s, "Štatistiky");
    await s.locator(".dlazdice").waitFor();
    assert.deepEqual((await s.locator(".dlazdice b").allTextContents()).map(Number), [305, 0, 174, 131, 154, 121, 22, 79]);
    await foto("statistiky");
    await s.getByRole("heading", { name: "Narodenia podľa storočí" }).scrollIntoViewIfNeeded();
    await s.getByRole("heading", { name: "Rekordy" }).scrollIntoViewIfNeeded();
    await foto("statistiky-dole");
    assert.ok(await s.evaluate(() => { const t = document.querySelector(".telo-prehladu"); return t.scrollWidth <= t.clientWidth; }));
    // časová os celého rodokmeňa a okolo osoby
    await tuk(s, "Časová os");
    if (meno === "telefon") await text(s, /286 osôb, bez dátumov 19/);
    else { await s.getByLabel("Všetkých").click(); await text(s, /286 osôb, bez dátumov 19/); }
    assert.equal(await s.locator(".os-osoba").count(), 286);
    await s.waitForTimeout(200);
    await foto("os");
    await s.goBack();
    await s.locator("#prehlad").waitFor({ state: "hidden" });
    await s.fill("#hladaj", "karel 1316");
    await s.locator("#osoby .osoba").first().click();
    await s.waitForFunction(() => document.querySelector("#karta h1")?.textContent.includes("Karel IV."));
    if (meno === "telefon") await tuk(s, "Zoznam osôb");
    await s.locator("#prehlady").click();
    await tuk(s, "Časová os");
    const os = (await volaj("casova_os", { okolo: 161 })).ok;
    await s.waitForFunction((n) => document.querySelectorAll(".os-osoba").length === n, os.persons.length);
    console.log("  Karel IV. a blízki na osi:", os.persons.length);
    await s.waitForTimeout(200);
    await foto("os-karel");
    const ja = await s.locator(".os-osoba[aria-current]").boundingBox();
    assert.ok(ja.x >= 0 && ja.x < rozmer.width && ja.y > 100 && ja.y < rozmer.height, "osobu je vidieť");
    // čiara Karla IV.: 62,5 roka v danej mierke
    const [sirka, mierka] = await s.evaluate(() => [document.querySelector(".os-osoba[aria-current] i").offsetWidth, osVolby.mierka]);
    assert.ok(Math.abs(sirka / mierka - 62.5) < 0.6, `dĺžka života ${sirka / mierka}`);
    await tuk(s, "Priblížiť");
    await s.waitForFunction((m) => osVolby.mierka > m, mierka);
    // rýchly odchod: cez viac osôb, potom šípka na zoznam a Iný rodokmeň
    await s.goBack();
    for (let i = 0; i < 3; i++) {
      const h = await s.locator("#karta h1").textContent();
      await s.locator("#karta .oddiel .osoba").first().click();
      await s.waitForFunction((h) => document.querySelector("#karta h1").textContent !== h, h);
    }
    if (meno === "telefon") {
      await tuk(s, "Späť na zoznam");
      await s.locator("#osoby .osoba").first().waitFor();
      assert.equal(await s.locator("#karta").isVisible(), false);
      await s.locator("#osoby .osoba").first().click();
      await s.locator("#karta h1").waitFor();
    }
    await vRodokmeni(s, /^Iný rodokmeň/);
    await s.locator(".strom").waitFor();
    assert.equal(await s.evaluate(() => history.state), null, "ďalšie Späť už zavrie aplikáciu");
    assert.deepEqual(chyby, []);
    await koniec();
  }
}

async function deti() {
  const { s, volaj, chyby, koniec } = await spusti({ width: 412, height: 892 });
  const foto = (m) => s.screenshot({ path: join(snimky, `deti-${m}.png`) });
  const id = async () => s.evaluate(() => otvorena);
  const karta = async () => (await volaj("karta", { id: await id() })).ok;
  await tuk(s, "Otvoriť súbor");
  await s.fill("#hladaj", "karel 1316");
  await s.locator("#osoby .osoba").first().click();
  await nadpis(s).waitFor();
  // dieťa ku konkrétnej manželke, bez otázky na druhého rodiča
  const pred = await karta();
  assert.deepEqual(await s.getByRole("button", { name: /^Pridať dieťa/ }).evaluateAll((e) => e.map((x) => x.title)), pred.unions.map((z) => `Pridať dieťa (${z.partner.given})`));
  const i = 2;
  const tlacidlo = s.getByRole("button", { name: "Pridať dieťa" }).nth(i);
  await tlacidlo.scrollIntoViewIfNeeded();
  await foto("tlacidla");
  await tlacidlo.click();
  await s.getByRole("heading", { name: `Dieťa: ${pred.person.name} a ${pred.unions[i].partner.name}` }).waitFor();
  await s.getByLabel("Meno", { exact: true }).fill("Nové");
  await tuk(s, "Uložiť");
  await s.locator("#karta .osoba", { hasText: "Nové" }).waitFor();
  const po = await karta();
  assert.deepEqual(po.unions.map((z) => z.children.length), pred.unions.map((z, j) => z.children.length + (j === i)));
  // nové dieťa nemá nikoho: partner, dieťa bez druhého rodiča, súrodenec
  await s.locator("#karta .osoba", { hasText: "Nové" }).click();
  await s.waitForFunction(() => document.querySelector("#karta h1").textContent.includes("Nové"));
  await foto("prazdne");
  await tuk(s, "Pridať dieťa");
  await s.getByLabel("Meno", { exact: true }).fill("Vnúča");
  await tuk(s, "Uložiť");
  await s.locator("#karta .osoba", { hasText: "Vnúča" }).waitFor();
  assert.equal((await karta()).unions[0].children.length, 1);
  await tuk(s, "Pridať súrodenca");
  await s.locator("#okno").getByRole("button", { name: "Súrodenec", exact: true }).click();
  await s.getByLabel("Meno", { exact: true }).fill("Ďalšie");
  await tuk(s, "Uložiť");
  await s.locator("#karta .osoba", { hasText: "Ďalšie" }).waitFor();
  // osoba bez rodičov: najprv matka, potom otec
  await vRodokmeni(s, /^Pridať osobu bez väzby/);
  await s.getByLabel("Meno", { exact: true }).fill("Sirota");
  await tuk(s, "Uložiť");
  await s.waitForFunction(() => document.querySelector("#karta h1")?.textContent.includes("Sirota"));
  await tuk(s, "Pridať rodiča");
  await s.locator("#okno").getByRole("button", { name: "Matka" }).click();
  await s.getByLabel("Meno", { exact: true }).fill("Mama");
  await tuk(s, "Uložiť");
  await s.locator("#karta .osoba", { hasText: "Mama" }).waitFor();
  await tuk(s, "Pridať otca");
  await s.getByLabel("Meno", { exact: true }).fill("Otec");
  await tuk(s, "Uložiť");
  await s.locator("#karta .osoba", { hasText: "Otec" }).waitFor();
  const r = (await karta()).parents;
  assert.deepEqual([r.length, r[0].father.given, r[0].mother.given], [1, "Otec", "Mama"]);
  assert.equal(await s.getByRole("button", { name: /^Pridať (otca|matku)$/ }).count(), 0);
  await tuk(s, "Odomknutá osoba, zamknúť");
  await s.getByRole("button", { name: "Osoba je zamknutá" }).waitFor();
  assert.equal(await s.locator("#karta .pero").count(), 0);
  assert.deepEqual(chyby, []);
  await koniec();
}

async function vystupy() {
  const { s, volaj, chyby, von, koniec } = await spusti({ width: 412, height: 892 });
  const foto = (m) => s.screenshot({ path: join(snimky, `export-${m}.png`) });
  const okno = s.locator("#okno");
  const zatvorPanel = async () => { if (await s.locator("#clona").isVisible()) await s.mouse.click(405, 500); };
  const uloz = async (sprava) => { await okno.getByRole("button", { name: "Uložiť" }).click(); await s.locator("#ozvena", { hasText: sprava }).waitFor({ timeout: 60000 }); await s.locator("#ozvena").evaluate((e) => { e.hidden = true; }); };
  const pdf = (meno) => { copyFileSync(`${von}.pdf`, join(snimky, `${meno}.pdf`)); return execFileSync("pdftotext", ["-layout", `${von}.pdf`, "-"]).toString().normalize("NFC"); };
  const strana = () => { const m = /Page size:\s+([\d.]+) x ([\d.]+)/.exec(execFileSync("pdfinfo", [`${von}.pdf`]).toString()); return [m[1], m[2]].map((x) => Math.round(x * 0.35278)); };
  await tuk(s, "Otvoriť súbor");
  await s.fill("#hladaj", "karel 1316");
  await s.locator("#osoby .osoba").first().click();
  await nadpis(s).waitFor();
  // živé dieťa s dátumom, ktorý sa nesmie dostať von
  const { ok: pridany } = await volaj("pridaj_pribuzneho", { osoba: 161, vztah: { child: { family: (await volaj("karta", { id: 161 })).ok.unions[0].family_id } }, lenJemu: false,
    zdroj: { new: await s.evaluate(() => { const u = novaOsoba("Female", "Žijúca"); u.names[0].given = "Ľubica"; u.living = true; u.events.push({ ...prazdnaUdalost("birth"), date: "7.8.1977" }); return u; }) } });
  assert.ok(pridany);
  const narodenie = (await volaj("co_doklada", { osoba: 161, ostatni: [], zapis: null })).ok[0].items.find((i) => i.kind === "birth").event;
  await volaj("uloz_zapis", { osoba: 161, ostatni: [], pramen: "Zbraslavská kronika", fotky: [], zapis: { page: "kniha II, kap. 7", link: [{ event: narodenie, person: null }] } });
  await s.evaluate(async () => { await ukazOsobu(161); });

  await vRodokmeni(s, /^Export do GEDCOM/);
  await foto("gedcom");
  await uloz(/^GEDCOM je uložený: 306 osôb/);
  let ged = readFileSync(`${von}.ged`, "utf8");
  assert.equal(ged.match(/^0 @.*@ INDI/gm).length, 306);
  assert.ok(ged.includes("Ľubica") && !ged.includes("1977"));
  assert.ok(ged.includes("3 PAGE kniha II, kap. 7") && ged.includes("1 TITL Zbraslavská kronika"), "prameň je aj v GEDCOM");
  await vRodokmeni(s, /^Export do GEDCOM/);
  await okno.getByLabel("Skryť údaje žijúcich osôb").uncheck();
  await uloz(/^GEDCOM je uložený/);
  ged = readFileSync(`${von}.ged`, "utf8");
  assert.ok(ged.includes("1977"));

  await zatvorPanel();
  await ukon(s, /^Karta do PDF/);
  await foto("karta");
  await okno.getByLabel("Pridať fotky").check();
  await uloz("PDF je uložené");
  let t = pdf("karta");
  assert.deepEqual(strana(), [210, 297]);
  for (const x of ["Karel IV. Lucemburský", "Eliška Přemyslovna", "Ľubica Žijúca", "Rodičia", "Súrodenci", "Poznámky", "Pramene", "Zbraslavská kronika", "kniha II, kap. 7", "Dokladá: Narodenie", "Fotky", "† 29.11.1378"]) assert.ok(t.includes(x), `v PDF chýba: ${x}`);
  assert.ok(!t.includes("1977"), "dátum žijúcej osoby je skrytý");
  await zatvorPanel();
  await ukon(s, /^Karta do PDF/);
  await okno.getByLabel("Skryť údaje žijúcich osôb").uncheck();
  await uloz("PDF je uložené");
  assert.ok(pdf("karta-vsetko").includes("7.8.1977"));

  await tuk(s, "Strom");
  for (const [smer, osob] of [["Predkovia", null], ["Potomkovia", null]]) {
    await s.getByLabel(smer).check();
    await s.locator("#strom .predok").first().waitFor();
    await s.waitForTimeout(500);
    const mena = await s.locator("#strom .predok b").allTextContents();
    await tuk(s, "Uložiť strom do PDF");
    await okno.getByText("Papier").waitFor();
    await foto(`strom-${smer}`);
    await uloz("PDF je uložené");
    t = pdf(`strom-${smer}`).replace(/\s+/g, "");
    for (const m of mena) { const slovo = m.split(/\s+/)[0]; assert.ok(t.includes(slovo), `v strome chýba ${m}`); }
    assert.ok(t.includes(`${smer}:KarelIV.`) && !t.includes("1977"));
    console.log("  PDF strom", smer, "osôb:", mena.length, "list mm:", strana().join(" × "));
  }
  for (const [papier, cakane] of [["A3", [420, 297]], ["A4", [297, 210]]]) {
    await tuk(s, "Uložiť strom do PDF");
    await okno.getByLabel(papier, { exact: true }).check();
    await uloz("PDF je uložené");
    assert.deepEqual(strana(), cakane);
  }
  assert.deepEqual(chyby, []);
  await koniec();
}

const SKUSOBNA = join(WEB, "../vzorky/Skusobna_rodina.atavia");
const VZORKY = join(dirname(fileURLToPath(import.meta.url)), "../vzorky");
/** Čo je na obrazovke príliš malé na prst (pod 44 bodov), zle čitateľné (kontrast pod 4,5 : 1), skrátené alebo širšie než obrazovka. */
const MERANIE = () => {
  const vid = (e) => { const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return false;
    const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)); const t = document.elementFromPoint(x, y); return t && (e.contains(t) || t.contains(e)) && getComputedStyle(e).visibility !== "hidden"; };
  const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
  const rgb = (t) => (t.match(/[\d.]+/g) || []).map(Number);
  const poz = (e) => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length && (c[3] ?? 1) > .5) return c; } return [255, 255, 255]; };
  const male = [], kontrast = [], orez = [];
  for (const e of document.querySelectorAll("button, a, input, select, textarea, summary, label.zaskrtnutie")) {
    if (!vid(e) || e.disabled) continue;
    const ciel = e.matches("input[type=radio],input[type=checkbox]") ? e.closest("label") ?? e : e;
    const r = ciel.getBoundingClientRect();
    if (r.width < 44 || r.height < 44) male.push(`${(e.getAttribute("aria-label") || e.textContent || e.type).trim().slice(0, 30)} ${Math.round(r.width)}×${Math.round(r.height)}`);
  }
  for (const e of document.querySelectorAll("body *")) {
    const t = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(" ");
    if (!t || !vid(e)) continue;
    const c = getComputedStyle(e), f = lum(rgb(c.color)), b = lum(poz(e)); const k = (Math.max(f, b) + .05) / (Math.min(f, b) + .05);
    const v = parseFloat(c.fontSize);
    if (k < 4.5 && !(v >= 24 && k >= 3) && !e.closest("[disabled]")) kontrast.push(`${t.slice(0, 25)} ${k.toFixed(1)}`);
    if (e.scrollWidth > e.clientWidth + 2 && c.overflow !== "visible" && c.textOverflow === "ellipsis") orez.push(t.slice(0, 40));
  }
  return { male: [...new Set(male)], kontrast: [...new Set(kontrast)], orez: [...new Set(orez)], preteka: document.documentElement.scrollWidth > innerWidth ? ["stránka"] : [] };
};
async function audit(meno, rozmer) {
  const { s, volaj, chyby, koniec } = await spusti(rozmer, SKUSOBNA);
  const siroky = rozmer.width >= 840;
  const nalezy = [];
  const zaber = async (n) => {
    await s.waitForTimeout(350);
    await s.screenshot({ path: join(snimky, `rozmery-${meno}-${n}.png`) });
    const { male, kontrast, orez, preteka } = await s.evaluate(MERANIE);
    for (const [co, x] of Object.entries({ male, kontrast, orez, preteka })) if (x.length) nalezy.push(`${n} ${co}: ${x.join("; ")}`);
  };
  await zaber("01-start");
  await tuk(s, "Otvoriť súbor"); await nadpis(s).waitFor(); // rodokmeň má úvodnú osobu
  await zaber("02-karta");
  if (!siroky) { await tuk(s, "Späť na zoznam"); }
  await zaber("03-zoznam");
  await s.locator("#filter").click(); await zaber("04-filter"); await s.keyboard.press("Escape");
  await s.locator("#ponuka").click(); await zaber("05-ponuka"); await s.keyboard.press("Escape");
  const otvor = async (m) => { await s.fill("#hladaj", m); await s.locator("#osoby .osoba").first().click(); await s.waitForTimeout(400); };
  await otvor("vzorkovsky jan"); await zaber("06-jan");
  await s.locator("#karta").evaluate((e) => e.scrollBy(0, 700)); await zaber("07-jan-nizsie");
  await s.locator("#karta").evaluate((e) => e.scrollTo(0, 1e6)); await zaber("08-jan-dole");
  await tuk(s, "Ponuka osoby"); await zaber("09-ukony");
  await s.keyboard.press("Escape"); await tuk(s, "Upraviť osobu"); await zaber("10-formular");
  await s.locator("#karta").evaluate((e) => e.scrollBy(0, 1100)); await zaber("11-formular-nizsie");
  await tuk(s, "Zrušiť úpravu"); await s.waitForTimeout(300);
  await tuk(s, "Pridať dieťa (Mária)"); await zaber("12-dieta"); await tuk(s, "Zrušiť úpravu"); await s.waitForTimeout(300);
  await tuk(s, "Strom"); await zaber("13-strom"); await s.getByLabel("Potomkovia").click(); await zaber("14-potomkovia"); await tuk(s, "Späť"); await s.waitForTimeout(300);
  if (!siroky) { await tuk(s, "Zoznam osôb"); await zaber("15-panel"); await s.goBack(); await s.waitForTimeout(300); await tuk(s, "Späť na zoznam"); }
  await otvor("jozef"); await zaber("16-zamknuta");
  if (!siroky) await tuk(s, "Späť na zoznam");
  await s.locator("#prehlady").click(); await zaber("17-vyrocia"); await tuk(s, "Časová os"); await zaber("18-os"); await tuk(s, "Mapa"); await zaber("22-mapa"); await tuk(s, "Štatistiky"); await zaber("19-stat"); await s.locator("#prehlad .casti").getByText("Pramene").click(); await zaber("23-pramene"); await tuk(s, "Zdvojené osoby"); await zaber("24-zdvojene"); await tuk(s, "Späť"); await s.waitForTimeout(300);
  await s.locator("#ponuka").click(); await s.locator("#okno").getByRole("button", { name: /^Nastavenia/ }).click(); await zaber("20-nastavenia"); await s.goBack(); await s.waitForTimeout(300);
  await s.locator("#ponuka").click(); await s.locator("#okno").getByRole("button", { name: /^Iný rodokmeň/ }).click(); await zaber("21-rodokmene");
  // zápis z prameňa a zlúčenie: formuláre aj okno so zápisom
  await s.locator(".strom .otvor").first().click(); await nadpis(s).waitFor();
  const [a, b] = (await volaj("otvor", { id: 1, heslo: null })).ok.osoby.filter((o) => o.given === "Ján" || o.given === "Ondrej").map((o) => o.id);
  const doklad = (await volaj("co_doklada", { osoba: a, ostatni: [], zapis: null })).ok[0].items.slice(0, 2).map((i) => ({ event: i.event, person: i.event ? null : a }));
  await volaj("uloz_zapis", { osoba: a, ostatni: [], pramen: "Matrika narodených 1890–1905, Čadca, zväzok XIX", fotky: [], zapis: { page: "str. 48, č. 112", url: "https://www.familysearch.org/ark:/61903/3:1:SK", note: "Joannes, otec Jozef", link: doklad } });
  await s.evaluate((id) => prejdi(id), a); await s.locator(".zapis").waitFor(); await s.locator(".zapis").scrollIntoViewIfNeeded(); await zaber("25-pramene-na-karte");
  await s.locator(".zapis").click(); await text(s, "Prepis alebo poznámka"); await zaber("26-zapis"); await tuk(s, "Upraviť zápis"); await s.getByLabel("Kniha alebo listina").waitFor(); await zaber("27-zapis-formular");
  await s.locator("#karta").evaluate((e) => e.scrollTo(0, 1e6)); await zaber("28-zapis-dole"); await tuk(s, "Zrušiť úpravu"); await s.waitForTimeout(300);
  await s.evaluate(([a, b]) => otvorZlucenie(a, b, true), [a, b]); await s.locator(".porovnanie").waitFor(); await zaber("29-zlucenie");
  await s.locator("#karta").evaluate((e) => e.scrollTo(0, 1e6)); await zaber("30-zlucenie-dole"); await tuk(s, "Zrušiť úpravu");
  assert.deepEqual(chyby, []);
  assert.deepEqual(nalezy, []);
  await koniec();
}
async function rozmery() {
  await audit("telefon", { width: 412, height: 892 });
  await audit("maly-telefon", { width: 360, height: 740 });
  await audit("tablet-vyska", { width: 800, height: 1280 });
  await audit("tablet", { width: 1280, height: 800 });
}

async function mapa() {
  for (const [meno, rozmer] of [["telefon", { width: 412, height: 892 }], ["tablet", { width: 1280, height: 800 }]]) {
    const { s, volaj, chyby, dlazdice, koniec } = await spusti(rozmer, SKUSOBNA);
    const foto = (m) => s.screenshot({ path: join(snimky, `mapa-${meno}-${m}.png`) });
    await tuk(s, "Otvoriť súbor");
    await nadpis(s).waitFor();
    if (meno === "telefon") await tuk(s, "Späť na zoznam");
    await s.locator("#prehlady").click();
    await tuk(s, "Mapa");
    if (meno === "tablet") { await s.locator(".znacka").first().waitFor(); await s.getByLabel("Všetkých").click(); }
    await text(s, /^12 miest/);
    const miest = () => s.evaluate(() => [...document.querySelectorAll(".znacka")].reduce((n, e) => n + e.miesta.length, 0));
    assert.equal(await miest(), 12);
    await s.waitForTimeout(500);
    await foto("vsetko");
    // celý svet od Pittsburghu po Slovensko: všetky značky sú na obrazovke
    const vidiet = () => s.evaluate(() => { const r = document.querySelector(".mapa").getBoundingClientRect(); return [...document.querySelectorAll(".znacka i")].every((e) => { const q = e.getBoundingClientRect(); return q.left >= r.left && q.right <= r.right && q.top >= r.top && q.bottom <= r.bottom; }); });
    assert.ok(await vidiet());
    // ťuknutie na skupinu priblíži, kým sa Slovensko nerozdelí
    await s.locator(".znacka.viac").first().click({ position: { x: 22, y: 8 } });
    await s.waitForTimeout(400);
    assert.ok(await s.locator(".znacka").count() > 5);
    assert.equal(await miest(), 12);
    await foto("slovensko");
    // stačí to, čo je na obrazovke, a každá dlaždica sa pýta raz
    assert.ok(dlazdice.length > 0 && dlazdice.length < 90, `dlaždíc ${dlazdice.length}`);
    assert.equal(new Set(dlazdice).size, dlazdice.length);
    assert.ok(dlazdice.every((d) => { const [z, x, y] = d.split("/").map(Number); return x >= 0 && y >= 0 && x < 2 ** z && y < 2 ** z; }));
    // miesto: osoby a navigácia
    const ukaz = async (n) => { await s.evaluate((n) => { mapaVolby.vybrane = n; mapaVolby.pohlad = null; return ukazPrehlad("mapa"); }, n); await s.locator(".mapa-list h2", { hasText: n }).waitFor(); await s.waitForTimeout(400); };
    await ukaz("Čadca");
    await foto("miesto");
    const cadca = (await volaj("mapa_miest", { okolo: null })).ok.places.find((m) => m.name === "Čadca");
    assert.equal(await s.locator(".mapa-udalosti p").count(), cadca.events.length);
    // značka stojí presne na svojej polohe: hrot je v strede mapy
    const [dx, dy] = await s.evaluate(() => { const r = document.querySelector(".mapa").getBoundingClientRect(), q = document.querySelector('.znacka[aria-pressed="true"] i').getBoundingClientRect(); const l = document.querySelector(".mapa-list").offsetHeight; return [q.left + q.width / 2 - r.left - r.width / 2, q.bottom - r.top - (r.height - l) / 2]; });
    assert.ok(Math.abs(dx) < 1.5 && Math.abs(dy) < 1.5, `hrot ${dx} ${dy}`);
    await tuk(s, "Otvoriť v navigácii");
    await s.waitForTimeout(200);
    assert.match(await s.evaluate(() => window.__otvorene), /^geo:49\.43\d+,18\.78\d+\?q=49\.43\d+,18\.78\d+$/);
    // posun prstom: mapa ide s ním a ťuknutie to nie je
    const kde = () => s.locator('.znacka[aria-pressed="true"]').boundingBox();
    const pred = await kde();
    const m = await s.locator(".mapa").boundingBox();
    await s.mouse.move(m.x + 60, m.y + 120); await s.mouse.down(); await s.mouse.move(m.x + 90, m.y + 140, { steps: 4 }); await s.mouse.up();
    await s.waitForTimeout(100);
    const po = await kde();
    assert.ok(Math.abs(po.x - pred.x - 30) < 1.5 && Math.abs(po.y - pred.y - 20) < 1.5, `posun ${po.x - pred.x} ${po.y - pred.y}`);
    assert.ok(await s.locator(".mapa-list").isVisible());
    // pomalé približovanie dvoma prstami: značky sa ani na jednej snímke nepohnú zo svojho miesta
    const skok = await s.evaluate(async () => {
      const m = document.querySelector(".mapa"), r = m.getBoundingClientRect(), v = mapaVolby.pohlad;
      m.setPointerCapture = () => {};
      const [x, y] = [r.left + r.width / 2, r.top + 160];
      const prst = (typ, id, o) => m.dispatchEvent(new PointerEvent(typ, { pointerId: id, clientX: x + o, clientY: y, bubbles: true }));
      const snimka = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      let najviac = 0, snimok = 0;
      const zmeraj = () => {
        const l = document.querySelector(".mapa-list"), stred = [r.left + r.width / 2, r.top + (r.height - (l.hidden ? 0 : l.offsetHeight)) / 2];
        const [cx, cy] = naBody(v.lat, v.lon, v.z);
        for (const e of document.querySelectorAll(".znacka")) {
          const [bx, by] = naBody(e.miesta[0].lat, e.miesta[0].lon, v.z), q = e.querySelector("i").getBoundingClientRect();
          najviac = Math.max(najviac, Math.abs(q.left + q.width / 2 - stred[0] - bx + cx), Math.abs(q.bottom - stred[1] - by + cy));
          snimok++;
        }
      };
      const povodne = { ...v };
      prst("pointerdown", 11, -60); prst("pointerdown", 12, 60);
      for (const smer of [0.4, -0.4]) for (let i = 1; i <= 60; i++) {
        const o = 60 + (smer > 0 ? i : 60 - i) * 0.4;
        prst("pointermove", 11, -o); prst("pointermove", 12, o);
        await snimka();
        zmeraj();
      }
      prst("pointerup", 11, -60); prst("pointerup", 12, 60);
      await new Promise((ok) => setTimeout(ok, 300));
      zmeraj();
      delete m.setPointerCapture;
      return { najviac, snimok, vratilo: Math.abs(v.z - povodne.z) };
    });
    assert.ok(skok.snimok > 100 && skok.najviac < 1.5 && skok.vratilo < 0.01, `značky ušli o ${JSON.stringify(skok)}`);
    // meno otvorí kartu a Späť vráti mapu tam, kde bola
    await s.locator(".mapa-udalosti .meno-odkaz").first().click();
    await nadpis(s).waitFor();
    await s.goBack();
    await s.locator('.znacka[aria-pressed="true"]').waitFor();
    assert.ok(Math.abs((await kde()).x - po.x) < 1.5);
    // bez podkladu sa nič nesťahuje a voľba sa zapamätá
    await s.getByLabel("Podklad z internetu").uncheck();
    const n = dlazdice.length;
    await tuk(s, "Ukázať všetky miesta");
    await s.waitForTimeout(300);
    assert.equal(dlazdice.length, n);
    assert.equal(await s.locator(".mapa img").count(), 0);
    await foto("bez-podkladu");
    await tuk(s, "Výročia"); await tuk(s, "Mapa");
    await s.locator(".znacka").first().waitFor();
    assert.equal(await s.getByLabel("Podklad z internetu").isChecked(), false);
    // doplnenie polohy: návrh, vlastné súradnice, krok späť
    await tuk(s, "bez polohy 1");
    await text(s, "Doplniť polohy");
    await foto("doplnit");
    await s.locator("#okno .navrh input").check();
    await s.locator("#okno").getByRole("button", { name: "Doplniť (1)" }).click();
    await text(s, /^13 miest/);
    assert.equal((await volaj("mapa_miest", { okolo: null })).ok.missing.length, 0);
    await s.locator("#ozvena button").click();
    await text(s, /^12 miest/);
    assert.deepEqual(await s.evaluate(() => ["49.4350, 18.7889", "49,435N 18,7889E", "33.9 S, 18.4 W", "abc", "95, 18"].map(citajPolohu)),
      [{ lat: 49.435, lon: 18.7889 }, { lat: 49.435, lon: 18.7889 }, { lat: -33.9, lon: -18.4 }, null, null]);
    // z karty: ťuknutie na miesto
    await tuk(s, "Späť");
    await s.fill("#hladaj", "vzorkovsky jan");
    await s.locator("#osoby .osoba").first().click();
    await s.waitForFunction(() => document.querySelector("#karta h1")?.textContent.includes("Ján"));
    await s.locator(".text-odkaz", { hasText: "Pittsburgh" }).first().click();
    await foto("ponuka-miesta");
    await s.getByRole("button", { name: "Ukázať na mape rodokmeňa" }).click();
    await s.locator(".mapa-list h2", { hasText: "Pittsburgh" }).waitFor();
    await tuk(s, "Späť");
    await nadpis(s).waitFor();
    assert.deepEqual(chyby, []);
    await koniec();
  }
}

/** Hrob: poloha z fotky, zo zariadenia aj ručne; čo sa zapíše a čo ukáže karta a mapa. */
async function hrob() {
  for (const [meno, rozmer] of [["telefon", { width: 412, height: 892 }], ["tablet", { width: 1280, height: 800 }]]) {
    const { s, volaj, chyby, koniec } = await spusti(rozmer, SKUSOBNA);
    const foto = (m) => s.screenshot({ path: join(snimky, `hrob-${meno}-${m}.png`) });
    await tuk(s, "Otvoriť súbor");
    await nadpis(s).waitFor();
    // žijúca osoba hrob nemá
    assert.equal(await s.getByRole("button", { name: "Pridať hrob" }).count(), 0);
    const jan = (await volaj("otvor", { id: 1, heslo: null })).ok.osoby.find((o) => o.given === "Ján" && o.surname === "Vzorkovský").id;
    await s.evaluate((id) => prejdi(id), jan);
    await s.waitForFunction(() => document.querySelector("#karta h1")?.textContent.includes("Ján"));
    await s.getByRole("button", { name: "Pridať hrob" }).scrollIntoViewIfNeeded();
    await foto("karta-bez");
    const pred = (await volaj("karta", { id: jan })).ok;
    await tuk(s, "Pridať hrob");
    assert.equal(await s.getByLabel("Názov hrobu").inputValue(), "Hrob Vzorkovský Ján");
    // bez polohy sa neuloží
    await tuk(s, "Uložiť");
    await text(s, /Chýba poloha hrobu/);
    await tuk(s, "Rozumiem");
    // fotka bez polohy
    await tuk(s, "Zistiť polohu");
    await foto("odkial");
    let [vyber] = await Promise.all([s.waitForEvent("filechooser"), s.getByRole("button", { name: /^Z fotky v zariadení/ }).click()]);
    await vyber.setFiles(join(VZORKY, "obrazky/dom.jpg"));
    await text(s, "V tejto fotke poloha nie je");
    await tuk(s, "Rozumiem");
    // fotka s polohou
    await tuk(s, "Zistiť polohu");
    [vyber] = await Promise.all([s.waitForEvent("filechooser"), s.getByRole("button", { name: /^Z fotky v zariadení/ }).click()]);
    await vyber.setFiles(join(VZORKY, "Hrob_s_polohou.jpg"));
    await text(s, "Pridať aj medzi fotky osoby");
    assert.equal(await s.getByLabel(/^Poloha/).inputValue(), "49.43500, 18.78890");
    await s.getByLabel("Názov hrobu").fill("Čadca, cintorín, hrob Vzorkovských");
    await foto("formular");
    await tuk(s, "Uložiť");
    await s.locator(".hrob").waitFor();
    await s.locator(".hrob").scrollIntoViewIfNeeded();
    await s.waitForTimeout(200);
    await foto("karta");
    const po = (await volaj("karta", { id: jan })).ok;
    assert.deepEqual(po.hrob, { miesto: "Čadca, cintorín, hrob Vzorkovských", lat: 49.435, lon: 18.7889, spolu: [] });
    assert.equal(po.media.length, pred.media.length + 1);
    // ostatné údaje osoby ostali
    assert.deepEqual(po.events.filter((u) => u.kind !== "burial").map((u) => [u.kind, u.date, u.place]), pred.events.map((u) => [u.kind, u.date, u.place]));
    assert.deepEqual([po.names, po.attributes, po.notes, po.groups], [pred.names, pred.attributes, pred.notes, pred.groups]);
    // z karty do navigácie
    await s.locator(".hrob .text-odkaz").click();
    await s.getByRole("button", { name: "Otvoriť v navigácii" }).click();
    await s.waitForFunction(() => window.__otvorene?.includes("49.435000,18.788900"));
    // Čadca sa na mape neposunula
    const cadca = (await volaj("mapa_miest", { okolo: null })).ok.places.find((m) => m.name === "Čadca");
    assert.notEqual(cadca.lat, 49.435);
    // úprava: poloha zariadenia, prvé meranie je hrubé
    await s.evaluate(() => {
      const poloha = {
        clearWatch: () => { window.__zastavene = true; },
        watchPosition: (ok) => { setTimeout(() => ok({ coords: { latitude: 49.1, longitude: 18.1, accuracy: 900 } }), 50); setTimeout(() => ok({ coords: { latitude: 49.43612, longitude: 18.79034, accuracy: 4.6 } }), 400); return 7; },
      };
      Object.defineProperty(navigator, "geolocation", { configurable: true, value: poloha });
    });
    await tuk(s, "Upraviť hrob");
    await tuk(s, "Zistiť polohu");
    await s.getByRole("button", { name: /^Z fotky: Hrob/ }).waitFor(); // aj fotka v rodokmeni má polohu
    await s.getByRole("button", { name: /^Som pri hrobe/ }).click();
    await text(s, "Poloha zariadenia, presnosť asi 5 m");
    assert.equal(await s.getByLabel(/^Poloha/).inputValue(), "49.43612, 18.79034");
    assert.ok(await s.evaluate(() => window.__zastavene));
    // odmietnuté povolenie povie, kde ho zapnúť
    await s.evaluate(() => { navigator.geolocation.watchPosition = (_, zle) => { setTimeout(() => zle({ code: 1 }), 20); return 8; }; });
    await tuk(s, "Zistiť polohu");
    await s.getByRole("button", { name: /^Som pri hrobe/ }).click();
    await text(s, /nemá povolenie na polohu/);
    await tuk(s, "Rozumiem");
    // názov celej obce neprejde
    await s.getByLabel("Názov hrobu").fill("Čadca");
    await tuk(s, "Uložiť");
    await text(s, /celé miesto, nielen hrob/);
    await tuk(s, "Rozumiem");
    await s.getByLabel("Názov hrobu").fill("Čadca, starý cintorín, hrob 12");
    await tuk(s, "Uložiť");
    await text(s, "49.43612, 18.79034");
    // spoločný hrob: stačí rovnaký názov, poloha sa doplní sama
    const maria = pred.unions[0].partner.id;
    await s.evaluate((id) => prejdi(id), maria);
    await s.waitForFunction((n) => document.querySelector("#karta h1")?.textContent.includes(n), pred.unions[0].partner.given);
    await tuk(s, "Pridať hrob");
    await s.getByLabel("Názov hrobu").fill("Čadca, starý cintorín, hrob 12");
    await s.getByLabel(/^Poloha/).focus();
    await text(s, "Poloha tohto miesta už v rodokmeni je");
    await tuk(s, "Uložiť");
    await text(s, "Spoločný hrob: Ján Vzorkovský");
    await s.locator(".hrob").scrollIntoViewIfNeeded();
    await foto("spolocny");
    // zamknutá osoba hrob ukáže, ale nedá zmeniť
    await volaj("zamkni_osobu", { id: maria, zamknuta: true });
    await s.evaluate((id) => ukazOsobu(id), maria);
    await s.waitForFunction(() => !document.querySelector('[aria-label="Upraviť hrob"]'));
    assert.equal(await s.locator(".hrob").count(), 1);
    assert.deepEqual(chyby, []);
    await koniec();
  }
}

/** Pramene: zápis pri viacerých osobách, snímka, oprava, odstránenie, prehľad kníh. */
async function pramene() {
  for (const [meno, rozmer] of [["telefon", { width: 412, height: 892 }], ["tablet", { width: 1280, height: 800 }]]) {
    const { s, volaj, chyby, koniec } = await spusti(rozmer, SKUSOBNA);
    const foto = async (m) => { await s.waitForTimeout(250); await s.screenshot({ path: join(snimky, `pramene-${meno}-${m}.png`) }); };
    await tuk(s, "Otvoriť súbor");
    await nadpis(s).waitFor();
    const jan = (await volaj("otvor", { id: 1, heslo: null })).ok.osoby.find((o) => o.given === "Ján" && o.surname === "Vzorkovský").id;
    const naJana = async () => { await s.evaluate((id) => prejdi(id), jan); await s.waitForFunction(() => document.querySelector("#karta h1")?.textContent.includes("Ján")); };
    await naJana();
    const pred = (await volaj("karta", { id: jan })).ok;
    await tuk(s, "Pridať zápis z prameňa");
    // prázdny zápis a zápis bez údaja neprejdú
    await tuk(s, "Uložiť");
    await text(s, "Zápis je prázdny");
    await tuk(s, "Rozumiem");
    await s.getByLabel("Kniha alebo listina").fill("Matrika N 1890–1905, Čadca");
    await s.getByLabel("Strana, číslo zápisu").fill("str. 48, č. 112");
    await s.getByLabel("Odkaz na snímku").fill("www.familysearch.org/ark:/61903/3:1:SK");
    await s.getByLabel("Prepis alebo poznámka").fill("Joannes, otec Jozef, roľník\nkmotor Juraj Vzorka");
    await foto("formular");
    await tuk(s, "Uložiť");
    await text(s, "Čo zápis dokladá?");
    await tuk(s, "Rozumiem");
    await s.getByLabel(/^Narodenie/).filter({ visible: true }).first().check();
    // otec je v rodokmeni zamknutý? potom sa zaškrtnúť nedá; matka áno
    const [otec, matka] = [pred.parents[0]?.father, pred.parents[0]?.mother];
    if (matka) {
      await s.locator("#formular summary", { hasText: matka.name }).click();
      await s.locator("#formular details", { hasText: matka.name }).getByLabel("Údaje o osobe").check();
    }
    assert.equal(await s.locator("#formular details").count(), [otec, matka].filter(Boolean).length);
    // iná osoba cez hľadanie
    await tuk(s, "Iná osoba");
    await s.locator("#okno").getByLabel(/^Hľadať/).fill("tomas");
    await foto("ina-osoba");
    await s.locator("#okno .osoba").first().click();
    await s.locator("#formular details", { hasText: "Tomáš" }).getByLabel("Údaje o osobe").check();
    await s.locator("#formular h2", { hasText: "Čo zápis dokladá" }).scrollIntoViewIfNeeded();
    await foto("co-doklada");
    // snímka z galérie
    await tuk(s, "Pridať snímku");
    const [vyber] = await Promise.all([s.waitForEvent("filechooser"), tuk(s, "Z galérie")]);
    await vyber.setFiles(join(VZORKY, "obrazky/dom.jpg"));
    await s.locator(".snimky img").waitFor();
    await s.locator(".snimky").scrollIntoViewIfNeeded();
    await foto("snimka");
    await tuk(s, "Uložiť");
    await s.locator(".zapis").waitFor();
    await s.locator(".zapis").scrollIntoViewIfNeeded();
    await foto("karta");
    const pocet = 2 + !!matka;
    await text(s, `Dokladá: Narodenie a ${pocet - 1} ${pocet === 2 ? "ďalší údaj" : "ďalšie údaje"}`);
    let po = (await volaj("karta", { id: jan })).ok;
    const zapis = po.events.find((u) => u.kind === "birth").citations[0];
    assert.deepEqual([zapis.page, zapis.images.length, zapis.shared], ["str. 48, č. 112", 1, pocet - 1]);
    // všetko ostatné na osobe ostalo, ako bolo
    const bez = (k) => k.events.map((u) => ({ ...u, citations: [] }));
    assert.deepEqual([bez(po), po.names, po.notes, po.attributes, po.media.length], [bez(pred), pred.names, pred.notes, pred.attributes, pred.media.length]);
    // z údaja rovno k zápisu, odkaz do prehliadača a snímka na celú obrazovku
    await tuk(s, "1 prameň");
    await text(s, "Prepis alebo poznámka");
    await foto("zapis");
    await s.locator("#okno .sikmy").click();
    await s.waitForFunction(() => window.__otvorene === "https://www.familysearch.org/ark:/61903/3:1:SK");
    await tuk(s, "Snímka 1");
    await s.locator("#prehliadac .platno img").waitFor();
    await foto("snimka-cela");
    await s.goBack();
    await s.locator("#prehliadac").waitFor({ state: "hidden" });
    // úprava osoby zápis nestratí
    await tuk(s, "Upraviť osobu");
    await s.getByLabel("Titul pred").fill("Ing.");
    await tuk(s, "Uložiť");
    await text(s, /Ing\. Ján/);
    assert.equal((await volaj("karta", { id: jan })).ok.events.find((u) => u.kind === "birth").citations.length, 1);
    // oprava platí všade; rozpísaná úprava sa pri Späť spýta
    await s.locator(".zapis").click();
    await tuk(s, "Upraviť zápis");
    assert.ok(await s.getByLabel(/^Narodenie/).filter({ visible: true }).first().isChecked());
    await s.getByLabel("Strana, číslo zápisu").fill("str. 49");
    await s.goBack();
    await text(s, "Zahodiť rozpísané zmeny?");
    await tuk(s, "Pokračovať v písaní");
    await tuk(s, "Uložiť");
    await text(s, "str. 49");
    // vyznačená časť snímky (z počítača) sa ukáže
    po = (await volaj("karta", { id: jan })).ok;
    const c = po.events.find((u) => u.kind === "birth").citations[0];
    await volaj("uloz_zapis", { osoba: jan, ostatni: [], pramen: "Matrika N 1890–1905, Čadca", fotky: [], zapis: { ...c, frames: [{ media: c.images[0], left: 250000, top: 500000, width: 500000, height: 250000 }] } });
    await s.evaluate((id) => ukazOsobu(id), jan);
    await s.waitForFunction(() => kartaOsoby.events.some((u) => u.citations[0]?.frames.length));
    await s.locator(".zapis").click();
    await tuk(s, "Snímka 1");
    await s.locator(".s-ramikom img").waitFor();
    const pomer = await s.evaluate(() => { const [o, r] = [".s-ramikom img", ".s-ramikom i"].map((x) => document.querySelector(x).getBoundingClientRect()); return [(r.left - o.left) / o.width, (r.top - o.top) / o.height, r.width / o.width, r.height / o.height].map((x) => Math.round(x * 100)); });
    assert.deepEqual(pomer, [25, 50, 50, 25]);
    await foto("ramik");
    await s.goBack();
    await s.locator("#prehliadac").waitFor({ state: "hidden" });
    // druhý zápis pri rovnakom údaji: údaj ponúkne výber; kniha z ponuky
    await tuk(s, "Pridať zápis z prameňa");
    await s.getByLabel("Kniha alebo listina").waitFor();
    assert.deepEqual(await s.locator("#pramene option").evaluateAll((e) => e.map((x) => x.value)), ["Matrika N 1890–1905, Čadca"]);
    await s.getByLabel("Kniha alebo listina").fill("Rodný list");
    await s.getByLabel(/^Narodenie/).filter({ visible: true }).first().check();
    await tuk(s, "Uložiť");
    await tuk(s, "2 pramene");
    await s.locator("#okno").getByRole("button", { name: /^Rodný list/ }).click();
    await text(s, /^Ján Vzorkovský: Narodenie/).catch(() => text(s, /Narodenie/));
    await tuk(s, "Zavrieť");
    // prehľad prameňov: kniha, jej zápisy, úprava a zlúčenie
    if (meno === "telefon") await tuk(s, "Zoznam osôb");
    await s.locator("#prehlady").click();
    await s.locator("#prehlad .casti").getByText("Pramene").click();
    await s.locator("#prehlad .pocet", { hasText: "2 pramene" }).waitFor();
    await foto("prehlad");
    await s.locator("#prehlad .zapis", { hasText: "Matrika" }).click();
    await s.locator(".zaznam").waitFor();
    assert.equal(await s.locator(".zaznam").count(), 1);
    assert.equal(await s.locator(".zaznam .meno-odkaz").count(), pocet);
    await foto("pramen");
    await tuk(s, "Upraviť prameň");
    await s.getByLabel("Archív").fill("Štátny archív v Žiline, pobočka Čadca");
    await s.goBack();
    await text(s, "Zahodiť rozpísané zmeny?");
    await tuk(s, "Pokračovať v písaní");
    await tuk(s, "Uložiť");
    await s.locator(".pramen .udaj", { hasText: "Štátny archív v Žiline" }).waitFor();
    // meno vedie na kartu a Späť vráti prameň
    await s.locator(".zaznam .meno-odkaz", { hasText: "Ján" }).click();
    await s.waitForFunction(() => document.querySelector("#karta h1")?.textContent.includes("Ján") && document.querySelector("#prehlad").hidden);
    await s.goBack();
    await s.locator(".zaznam").waitFor();
    await tuk(s, "Ponuka prameňa");
    await foto("ponuka-pramena");
    await s.locator("#okno").getByRole("button", { name: /^Zlúčiť s iným/ }).click();
    await s.locator("#okno").getByRole("button", { name: /^Rodný list/ }).click();
    await s.locator(".pramen h2", { hasText: "Rodný list" }).waitFor();
    assert.equal(await s.locator(".zaznam").count(), 2);
    assert.equal(await s.locator(".pramen .udaj", { hasText: "Štátny archív" }).count(), 1, "archív sa doplnil");
    // krok späť z ozveny vráti obe knihy
    await s.locator("#ozvena button").click();
    await s.waitForFunction(() => document.querySelectorAll(".zaznam").length === 1);
    await s.goBack();
    await s.locator("#prehlad .pocet", { hasText: "2 pramene" }).waitFor();
    await s.goBack();
    await s.locator("#prehlad").waitFor({ state: "hidden" });
    // odstránenie zápisu z karty: kniha ostane, údaj ostane
    await s.locator(".zapis", { hasText: "Matrika" }).click();
    await tuk(s, "Upraviť zápis");
    await tuk(s, "Odstrániť zápis");
    await text(s, `Zmizne pri všetkých údajoch, ktoré dokladá (${pocet})`);
    await tuk(s, "Odstrániť");
    await s.waitForFunction(() => document.querySelectorAll(".zapis").length === 1);
    po = (await volaj("karta", { id: jan })).ok;
    assert.deepEqual(bez(po).find((u) => u.kind === "birth"), bez(pred).find((u) => u.kind === "birth"));
    const knihy = (await volaj("pramene")).ok;
    assert.deepEqual(knihy.map((x) => [x.title, x.records]).sort(), [["Matrika N 1890–1905, Čadca", 0], ["Rodný list", 1]]);
    // odstránenie celej knihy
    if (meno === "telefon") await tuk(s, "Zoznam osôb");
    await s.locator("#prehlady").click();
    await s.locator("#prehlad .zapis", { hasText: "Rodný list" }).click();
    await tuk(s, "Ponuka prameňa");
    await s.locator("#okno").getByRole("button", { name: "Odstrániť prameň" }).click();
    await tuk(s, "Odstrániť");
    await s.locator("#prehlad .pocet", { hasText: "1 prameň" }).waitFor();
    assert.equal((await volaj("karta", { id: jan })).ok.events.find((u) => u.kind === "birth").citations.length, 0);
    assert.deepEqual(chyby, []);
    await koniec();
  }
}

/** Zdvojené osoby: ponuka dvojíc, výmena strán, voľba údajov, krok späť, zamknutá osoba, zlúčenie z karty. */
async function zdvojene() {
  for (const [meno, rozmer] of [["telefon", { width: 412, height: 892 }], ["tablet", { width: 1280, height: 800 }]]) {
    const { s, volaj, chyby, koniec } = await spusti(rozmer, SKUSOBNA);
    const foto = async (m) => { await s.waitForTimeout(250); await s.screenshot({ path: join(snimky, `zdvojene-${meno}-${m}.png`) }); };
    await tuk(s, "Otvoriť súbor");
    await nadpis(s).waitFor();
    const jan = (await volaj("otvor", { id: 1, heslo: null })).ok.osoby.find((o) => o.given === "Ján" && o.surname === "Vzorkovský").id;
    const pred = (await volaj("karta", { id: jan })).ok;
    const [rok] = pred.events.find((u) => u.kind === "birth").date.match(/\d{4}/);
    const naZdvojene = async () => {
      if (!(await s.locator("#prehlady").isVisible())) await tuk(s, "Zoznam osôb");
      await s.locator("#prehlady").click();
      await tuk(s, "Zdvojené osoby");
    };
    await naZdvojene();
    await text(s, "Nikto nevyzerá zapísaný dvakrát.");
    assert.ok(await s.evaluate(() => { const z = document.querySelector("#prehlad .casti [aria-current]").getBoundingClientRect(); return z.left >= 0 && z.right <= innerWidth + 1; }), "zvolenú záložku vidieť");
    await tuk(s, "Späť");
    // druhý Ján, pridaný cez ponuku
    await vRodokmeni(s, /^Pridať osobu bez väzby/);
    await s.getByLabel("Meno", { exact: true }).fill("Ján");
    await s.getByLabel("Priezvisko", { exact: true }).fill("Vzorkovský");
    await s.locator("#formular section", { hasText: "Narodenie" }).getByLabel(/^Dátum/).fill(rok);
    await s.locator("#formular section", { hasText: "Narodenie" }).getByLabel("Miesto").first().fill("Bratislava");
    await s.getByLabel("Pridať udalosť").selectOption("education");
    await s.getByLabel("Vzdelanie", { exact: true }).last().fill("Kováčsky učeň");
    await tuk(s, "Uložiť");
    await s.waitForFunction(() => document.querySelector("#karta h1")?.textContent.includes("Ján"));
    const druhy = await s.evaluate(() => otvorena);
    assert.notEqual(druhy, jan);
    await naZdvojene();
    await text(s, "1 dvojica na posúdenie");
    await foto("zoznam");
    await s.locator(".dvojnici").click();
    await s.locator(".porovnanie").waitFor();
    await foto("porovnanie");
    // Späť bez zmeny sa nepýta a vráti zoznam dvojíc
    await s.goBack();
    await s.locator(".dvojnici").click();
    await s.locator(".porovnanie").waitFor();
    assert.equal(await s.evaluate(() => document.querySelector(".strana[aria-pressed=true] small").textContent), "ostane");
    // výmena strán a späť
    const [ostava, zanika] = [s.locator('.strana[aria-pressed="true"]'), s.locator('.strana[aria-pressed="false"]')];
    const vlavo = await ostava.textContent();
    await zanika.click();
    await s.waitForFunction((t) => document.querySelector(".strana[aria-pressed=true]").textContent !== t || true, vlavo);
    await s.waitForTimeout(300);
    await zanika.click();
    await s.waitForTimeout(300);
    // miesto narodenia prevezmeme z druhého zápisu
    const miesto = s.locator(".rozdiel", { hasText: "Bratislava" });
    await miesto.getByLabel("Bratislava").check();
    await miesto.scrollIntoViewIfNeeded();
    await foto("rozdiely");
    await tuk(s, "Zlúčiť");
    await s.waitForFunction((id) => otvorena === id && document.querySelector("#prehlad").hidden, jan);
    await text(s, "Kováčsky učeň");
    await foto("po-zluceni");
    let po = (await volaj("karta", { id: jan })).ok;
    assert.equal(po.events.find((u) => u.kind === "birth").place, "Bratislava");
    assert.equal(po.events.find((u) => u.kind === "birth").date, pred.events.find((u) => u.kind === "birth").date, "presnejší dátum ostal");
    assert.deepEqual([po.parents.length, po.unions.length, po.media.length], [pred.parents.length, pred.unions.length, pred.media.length]);
    assert.ok("chyba" in (await volaj("karta", { id: druhy })), "druhý zápis zanikol");
    // Späť zo zlúčenej osoby je zoznam dvojíc, teraz prázdny
    await s.goBack();
    await text(s, "Nikto nevyzerá zapísaný dvakrát.");
    // krok späť vráti obe osoby
    await volaj("krok", { spat: true }).then(({ ok }) => s.evaluate((z) => { prevezmi(z); return ukazPrehlad(); }, ok));
    await text(s, "1 dvojica na posúdenie");
    assert.deepEqual((await volaj("karta", { id: jan })).ok, pred);
    // zamknutá osoba: porovnať sa dá, zlúčiť nie
    await volaj("zamkni_osobu", { id: druhy, zamknuta: true });
    await s.locator(".dvojnici").click();
    await text(s, /^Zamknutá osoba: Ján/);
    await foto("zamknuta");
    await tuk(s, "Zlúčiť");
    await text(s, "Osoba je zamknutá");
    await tuk(s, "Rozumiem");
    await volaj("zamkni_osobu", { id: druhy, zamknuta: false });
    // nie sú totožné: dvojica zmizne
    await tuk(s, "Nie sú totožné");
    await text(s, "Nikto nevyzerá zapísaný dvakrát.");
    await tuk(s, "Späť");
    // z karty osoby sa dajú zlúčiť aj tak
    await s.evaluate((id) => prejdi(id), druhy);
    await s.waitForFunction((id) => otvorena === id, druhy);
    await ukon(s, /^Zlúčiť s inou osobou/);
    await s.locator("#okno .osoba").first().waitFor();
    await foto("s-kym");
    assert.match(await s.locator("#okno .osoba").first().textContent(), /Ján/);
    await s.locator("#okno").getByLabel(/^Hľadať/).fill("vzorkovsky jan");
    await s.locator("#okno .osoba").first().click();
    await s.locator(".porovnanie").waitFor();
    assert.equal(await s.getByRole("button", { name: "Nie sú totožné" }).count(), 0);
    await zanika.click(); // ostane pôvodný Ján, otvorená osoba zanikne
    await s.waitForTimeout(300);
    await tuk(s, "Zlúčiť");
    await s.waitForFunction((id) => otvorena === id, jan);
    assert.equal((await volaj("karta", { id: jan })).ok.unions.length, pred.unions.length);
    await s.goBack(); // zaniknutá osoba sa v histórii preskočí
    await s.waitForTimeout(400);
    assert.notEqual(await s.evaluate(() => otvorena), druhy);
    assert.deepEqual(chyby, []);
    await koniec();
  }
}

/** Historické udalosti na osi: rozloženie popisov, kto vtedy žil, vypnutie, vlastné udalosti zo súboru. */
async function dejiny() {
  for (const [meno, rozmer] of [["telefon", { width: 412, height: 892 }], ["tablet", { width: 1280, height: 800 }]]) {
    const { s, volaj, chyby, koniec } = await spusti(rozmer, SKUSOBNA);
    const foto = (m) => s.screenshot({ path: join(snimky, `dejiny-${meno}-${m}.png`) });
    await tuk(s, "Otvoriť súbor");
    await nadpis(s).waitFor();
    if (meno === "telefon") await tuk(s, "Späť na zoznam");
    await s.locator("#prehlady").click();
    await tuk(s, "Časová os");
    if (meno === "tablet") { await s.locator(".os-osoba").first().waitFor(); await s.getByLabel("Všetkých").click(); }
    await text(s, /26 osôb/);
    await s.locator(".os-dejiny button").first().waitFor();
    await s.waitForTimeout(250);
    await foto("os");
    // popisy sa neprekrývajú, žiadna udalosť sa nestratila, tieň sedí s rokmi
    const kontrola = () => s.evaluate(async () => {
      const r = [...document.querySelectorAll(".os-dejiny button")].map((e) => e.getBoundingClientRect());
      const prekryv = r.some((a, i) => r.some((b, j) => j > i && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5));
      const orezane = [...document.querySelectorAll(".os-dejiny button")].filter((e) => e.scrollWidth > e.clientWidth + 1).length;
      const pocet = [...document.querySelectorAll(".os-dejiny button")].reduce((n, e) => n + 1 + (+(e.querySelector("b")?.textContent ?? 0)), 0);
      const t = await invoke("casova_os", { okolo: null }), od = Math.floor(Math.min(...t.persons.map((o) => o.from)) / 10) * 10, po = Math.ceil(Math.max(...t.persons.map((o) => o.to)) / 10) * 10;
      const vsetky = await dejinyPre(od, po), vojna = vsetky.find((u) => u.nazov === "1. svetová vojna");
      const tien = [...document.querySelectorAll(".os-doba")].map((e) => [e.offsetLeft, e.offsetWidth]), m = osVolby.mierka;
      return { prekryv, orezane, pocet, ma: vsetky.length, m, tien: tien.some(([x, w]) => Math.abs(x - ((vojna.od - od) * m + 16)) < 1.5 && Math.abs(w - Math.max(3, (vojna.po - vojna.od) * m)) < 1.5) };
    });
    const k1 = await kontrola();
    assert.ok(!k1.prekryv && !k1.orezane && k1.tien && k1.pocet === k1.ma, JSON.stringify(k1));
    // kto žil počas 1. svetovej vojny
    await s.locator(".os-dejiny button", { hasText: "1. svetová vojna" }).evaluate((e) => e.click());
    const moznosti = s.locator("#okno .moznosti button");
    await moznosti.first().waitFor();
    if (await s.locator("#okno h2", { hasText: "Udalosti" }).count()) await moznosti.filter({ hasText: "1. svetová vojna" }).click();
    await text(s, /^28\.7\.1914 – 11\.11\.1918\./);
    await foto("vojna");
    const zili = await s.locator("#okno .moznosti button").allTextContents();
    console.log("  počas 1. svetovej vojny:", zili.length, zili.join(" | "));
    const os = (await volaj("casova_os", { okolo: null })).ok.persons;
    assert.equal(zili.length, os.filter((o) => o.from < 1918.87 && o.to > 1914.57).length);
    // meno otvorí kartu, Späť vráti os
    await s.locator("#okno .moznosti button", { hasText: "Ján Vzorkovský" }).click();
    await s.waitForFunction(() => document.querySelector("#karta h1")?.textContent.includes("Ján"));
    await s.goBack();
    await s.locator(".os-dejiny").waitFor();
    // priblíženie oddelí ďalšie udalosti
    const popisov = await s.locator(".os-dejiny button").count();
    await tuk(s, "Priblížiť"); await tuk(s, "Priblížiť");
    await s.waitForTimeout(300);
    assert.ok(await s.locator(".os-dejiny button").count() > popisov);
    const k2 = await kontrola();
    assert.ok(!k2.prekryv && k2.tien && k2.pocet === k2.ma, JSON.stringify(k2));
    await foto("priblizene");
    // vypnutie sa zapamätá
    await s.getByLabel("Historické udalosti").uncheck();
    await s.locator(".os-dejiny").waitFor({ state: "detached" });
    await tuk(s, "Výročia"); await tuk(s, "Časová os");
    await s.locator(".os-osoba").first().waitFor();
    assert.equal(await s.locator(".os-dejiny, .os-doba").count(), 0);
    await s.getByLabel("Historické udalosti").check();
    await s.locator(".os-dejiny").waitFor();
    // čítanie dátumov vrátane tých, ktoré si človek zapísal v Atavii
    assert.deepEqual(await s.evaluate(() => [dejinna("a", "14. 6. 1866", "", 1), dejinna("b", "1866", "1867", 1), dejinna("c", "hocičo", "", 1), dejinna("", "1866", "", 1)].map((u) => u && [u.kedy, Math.floor(u.od), u.trva])),
      [["14.6.1866", 1866, false], ["1866 – 1867", 1866, true], null, null]);
    assert.deepEqual(await s.evaluate(() => DEJINY.filter((x) => !dejinna(...x)).length), 0);
    assert.deepEqual(chyby, []);
    await koniec();
  }
}

await pramene();
console.log("pramene v poriadku");
await zdvojene();
console.log("zdvojené osoby v poriadku");
await hrob();
console.log("hrob v poriadku");
await dejiny();
console.log("dejiny v poriadku");
await mapa();
console.log("mapa v poriadku");
await rozmery();
console.log("rozmery v poriadku");
await deti();
console.log("deti v poriadku");
await vystupy();
console.log("export v poriadku");
await prehlady();
console.log("prehľady v poriadku");
await karta();
console.log("karta v poriadku");
await upravy();
console.log("úpravy v poriadku");
await filtre();
console.log("filtre v poriadku");
await nastavenia();
console.log("nastavenia v poriadku");
await strom();
console.log("strom v poriadku");
await fotky();
console.log("fotky v poriadku");
await telefon();
console.log("telefón v poriadku");
await tablet();
console.log("tablet v poriadku");
