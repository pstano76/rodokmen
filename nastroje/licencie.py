#!/usr/bin/env python3
"""Zostaví web/licencie.txt: texty licencií všetkého, čo je v APK. Spustiť po zmene Cargo.lock."""
import collections, json, os, re, subprocess

KOREN = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(KOREN)
meta = json.loads(subprocess.check_output(
    ["cargo", "metadata", "--format-version", "1", "--filter-platform", "aarch64-linux-android", "--locked"]))
baliky = {p["id"]: p for p in meta["packages"]}
uzly = {n["id"]: n for n in meta["resolve"]["nodes"]}
videne, rad = set(), [next(i for i, p in baliky.items() if p["name"] == "rodokmen")]
while rad:
    i = rad.pop()
    if i not in videne:
        videne.add(i)
        rad += [d["pkg"] for d in uzly[i]["deps"] if any(k["kind"] is None for k in d["dep_kinds"])]


def citaj(cesta):
    with open(cesta, encoding="utf-8", errors="replace") as f:
        return f.read().replace("\r\n", "\n").strip()


texty = collections.OrderedDict()  # bez medzier -> (text, mená)


def pridaj(meno, text):
    texty.setdefault(re.sub(r"\s+", " ", text), (text, []))[1].append(meno)


zoznam, bez_textu = [], []
for p in sorted((baliky[i] for i in videne if baliky[i]["source"]), key=lambda p: (p["name"], p["version"])):
    meno = f'{p["name"]} {p["version"]}'
    zoznam.append(f'{meno} | {p["license"]} | {p["repository"] or "https://crates.io/crates/" + p["name"]}')
    d = os.path.dirname(p["manifest_path"])
    subory = [x for x in sorted(os.listdir(d))
              if re.match(r"(?i)(licen[cs]e|copying|notice|unlicense|copyright)", x) and os.path.isfile(f"{d}/{x}")]
    if not subory:
        bez_textu.append(f'{meno}: {p["license"]}, autori: {", ".join(p["authors"]) or "pozri zdroj"}')
    for x in subory:
        pridaj(meno, citaj(f"{d}/{x}"))
# databáza a šifrovanie v jazyku C, ktoré prekladajú zostavovacie skripty knižníc
for p in meta["packages"]:
    if p["name"] in ("openssl-src", "sqlcipher-src"):
        d = os.path.dirname(p["manifest_path"])
        for x in (["openssl/LICENSE.txt"] if p["name"] == "openssl-src"
                  else ["sqlcipher/LICENSE-sqlcipher", "sqlcipher/LICENSE-libtomcrypt", "LICENSE"]):
            pridaj(f'{p["name"]} {p["version"]}', citaj(f"{d}/{x}"))
pridaj("písma Noto Sans", citaj("jadro/atavia-core/fonts/OFL.txt"))
for x in ("Brygada-1918", "Alegreya-Sans"):
    pridaj(f"písmo {x.replace('-', ' ')}", citaj(f"web/pisma/OFL-{x}.txt"))
pridaj("jsPDF 4.2.1 (https://github.com/parallax/jsPDF)", citaj("web/pdf/LICENSE-jsPDF.txt"))
pridaj("písmo AtaviaSymbols (z DejaVu)", citaj("jadro/atavia-core/fonts/DejaVu-LICENSE.txt"))

ciara = "\n\n" + "=" * 60 + "\n"
von = ["Licencie súčastí aplikácie Rodokmeň",
       "Zoznam obcí: GeoNames (https://www.geonames.org), CC BY 4.0, https://creativecommons.org/licenses/by/4.0/, upravený výber.\n"
       "Podklad mapy: © prispievatelia OpenStreetMap, https://www.openstreetmap.org/copyright, údaje pod ODbL 1.0. V APK nie je, sťahuje sa pri prezeraní.\n"
       "Android časť obsahuje aj knižnice AndroidX, Material Components a Kotlin, Apache-2.0 (text je nižšie).",
       "Aplikácia Rodokmeň a jadro Atavia 2 (© Martin \"Nethar\" Doležal)\n\n" + citaj("LICENSE"),
       "Použité knižnice\n\n" + "\n".join(zoznam),
       "Knižnice, ktoré text licencie nepribaľujú\n\n" + "\n".join(bez_textu)
       + "\n\nMPL-2.0: https://mozilla.org/MPL/2.0/, ostatné znenia sú nižšie pri iných knižniciach."]
von += [", ".join(dict.fromkeys(mena)) + "\n\n" + text for text, mena in texty.values()]
with open("web/licencie.txt", "w", encoding="utf-8") as f:
    f.write(ciara.join(von) + "\n")
print(len(zoznam), "knižníc,", len(texty), "textov")
