# ZASADY_VYVOJA.md

Projekt: rodinný rodokmeň pre Android na základe programu Atavia 2
Verzia dokumentu: 0.22 (28.12.2026)
Stav: 0.7.0 so vzhľadom potvrdená. 0.11.0 so skúšobnou rodinou a úpravami rozmiestnenia potvrdená. 0.12.0 s mapou a navigáciou potvrdená s jednou chybou (značky pri približovaní skákali). 0.13.0 s opravou, historickými udalosťami a hrobom a 0.14.0 s prameňmi a zlúčením zdvojených osôb čakajú na spoločnú skúšku. Synchronizácia ostáva v pláne

## 1. Rozhodnutia

| # | Dátum | Rozhodnutie | Dôvod |
|---|---|---|---|
| R1 | 27.12.2026 | Ideme cestou B (Atavia pre Android) s možným prechodom na C (vlastný program) | Pôvodný autor vydáva zmeny veľmi rýchlo a smer vývoja nie je istý |
| R2 | 27.12.2026 | Mobil musí vedieť aj zapisovať, nielen prezerať | Počítač nie je po ruke |
| R3 | 27.12.2026 | Používatelia: rodina, nie verejnosť | Určil vlastník projektu |
| R4 | 27.12.2026 | Jadro Atavie prevziať bez zmien, obrazovky pre mobil písať vlastné (pôvodne N1 a N2) | Schválil vlastník projektu |
| R5 | 27.12.2026 | Jadro zmrazené na 2.1.26, commit d99dc06c7cefe147366c320039b4471d14a4ffaa (pôvodne N3) | Súčasť schváleného postupu |
| R6 | 27.12.2026 | APK sa zostavuje na GitHube, účet pstano76 | Určil vlastník projektu |
| R7 | 27.12.2026 | Zariadenia: Pixel 10a, Lenovo Yoga Tab 11, ostatné najmenej Android 10 | Určil vlastník projektu |
| R8 | 27.12.2026 | Názov Rodokmeň, označenie sk.pstano.rodokmen (pôvodne N4), ak dodržíme licenčné podmienky | Schválil vlastník projektu |
| R9 | 27.12.2026 | Repozitár aj APK sú verejné (nahrádza návrh N5) | Rodina si APK stiahne bez účtu a zdrojový kód je dostupný každému |
| R10 | 27.12.2026 | Pridať mazanie osoby a nahradenie rodokmeňa novším súborom (verzia 0.3.0) | Schválil vlastník projektu |
| R11 | 27.12.2026 | Fotky: prezeranie, pridanie z galérie a odfotením, portrét (verzia 0.4.0) | Schválil vlastník projektu |
| R12 | 27.12.2026 | Fotky sa pri pridaní zmenšia na najviac 2 500 bodov na dlhšej strane | Schválil vlastník projektu |
| R13 | 27.12.2026 | Strom na dotyk: najprv predkovia (verzia 0.5.0), potomkovia neskôr | Schválil vlastník projektu |
| R14 | 27.12.2026 | Zmeny z viacerých zariadení sa majú spájať cez spoločný súbor na Disku Google, ako v HomeEnergies a BločekQR | Želanie vlastníka projektu, v oboch appkách to funguje |
| R15 | 27.12.2026 | Vlastný vzhľad odlišný od ostatných appiek vlastníka | Želanie vlastníka projektu |
| R16 | 27.12.2026 | Úpravy v mobile majú byť plnohodnotné ako na počítači | Na počítač sa vlastník dostane zriedka, zmeny by inak nevznikali |
| R17 | 27.12.2026 | Synchronizácia len medzi telefónom a tabletom. Program pre Windows ostáva zatiaľ na jeho autorovi | Určil vlastník projektu |
| R18 | 27.12.2026 | Synchronizácia zatiaľ ostáva v pláne. Spoločný súbor sa smie rozdeliť na menšie časti | Určil vlastník projektu |
| R19 | 27.12.2026 | Doplniť nastavenia, o programe, úvodnú osobu, ikony, filtre, oddeliť rodičov od súrodencov (verzia 0.8.0) | Želanie vlastníka projektu |
| R20 | 27.12.2026 | Potom výročia, časová os, mapa, štatistiky, export | Želanie vlastníka projektu |
| R21 | 27.12.2026 | Zamknúť a odomknúť všetky osoby naraz. Úkony s osobou v jednej ikone, len pri odomknutej osobe. Zámok ako ikona. Na výšku výsuvný zoznam (verzia 0.8.1) | Želanie vlastníka projektu |
| R22 | 27.12.2026 | Export do GEDCOM a PDF | Schválil vlastník projektu |
| R23 | 27.12.2026 | Mapa vychádza z miest v rodokmeni a miesto sa dá otvoriť v navigácii zariadenia | Určil vlastník projektu |
| R24 | 27.12.2026 | Osoba sa odomyká len v ponuke ⋮, ikona zámku na karte iba ukazuje stav a zamyká. Ceruzka je pri každej časti karty odomknutej osoby | Aby nedošlo k náhodnému odomknutiu |
| R25 | 27.12.2026 | Odobratý alebo vymenený portrét ostane medzi fotkami a dá sa znova vybrať, terajší je zaškrtnutý | Určil vlastník projektu |
| R26 | 27.12.2026 | Rýchly odchod: šípka na karte ide rovno na zoznam, v ponuke ⋮ je Iný rodokmeň | Želanie vlastníka projektu |
| R27 | 27.12.2026 | Dieťa, partner, rodič a súrodenec sa pridávajú priamo v ich časti karty (od 0.12.0 podľa R34) | Vlastník projektu nenašiel, kde sa pridávajú deti |
| R28 | 27.12.2026 | Do PDF ide karta osoby aj strom. Export má prepínač na skrytie údajov žijúcich, predvolene zapnutý | Určil vlastník projektu |
| R29 | 27.12.2026 | Skúšobný rodokmeň vymyslenej rodiny je súčasťou projektu (`vzorky/`) | Želanie vlastníka projektu, dá sa zdieľať aj skúšať bez skutočných údajov |
| R30 | 27.12.2026 | Navigácia: Google Maps, Mapy.com a OsmAnd | Používa ich vlastník projektu |
| R31 | 27.12.2026 | Kópia projektu je aj v počítači vlastníka medzi ostatnými projektmi, v priečinku `Rodokmen`. Hlavný zdroj ostáva GitHub | Želanie vlastníka projektu |
| R32 | 27.12.2026 | Mapa má podklad OpenStreetMap z internetu s vypínačom, rovnako ako Atavia pre Windows | Schválil vlastník projektu |
| R33 | 27.12.2026 | Dve ponuky ⋮: na karte len úkony s osobou, nad zoznamom len úkony s rodokmeňom. Horná ceruzka otvorí formulár hneď | Schválil vlastník projektu |
| R34 | 27.12.2026 | Pridáva sa ikonou + bez textu pri nadpise (Rodičia, Súrodenci, Deti, Ďalší partner, Fotky). Tlačidiel má byť čo najmenej | Želanie vlastníka projektu |
| R35 | 27.12.2026 | Popisy údajov sú červené a tučné, údaje majú farbu bežného písma | Popis splýval s vyplnenými údajmi |
| R36 | 27.12.2026 | Na časovej osi sú historické udalosti, ťuknutie ukáže, kto vtedy žil a koľko mal rokov. Dajú sa vypnúť | Želanie vlastníka projektu, kontext doby |
| R37 | 27.12.2026 | Osobe, ktorá nežije, sa dá zapísať hrob s polohou: zo zariadenia, z fotky (EXIF) alebo ručne | Želanie vlastníka projektu |
| R38 | 27.12.2026 | Posuvník rokov a čiary sťahovania na mape zatiaľ nie | Určil vlastník projektu |
| R39 | 27.12.2026 | Pramene a zlúčenie zdvojených osôb idú pred synchronizáciou | Schválil vlastník projektu |
| R40 | 28.12.2026 | Biblický rodokmeň bude samostatný súbor podľa katolíckej Biblie. Kde sa iné vydanie líši, platí katolícke | Určil vlastník projektu |
| R41 | 28.12.2026 | Roky v biblickom rodokmeni sa rátajú od Adama | Určil vlastník projektu. Jadro pozná len roky 1 až 9999, roky pred Kristom nie |
| R42 | 28.12.2026 | Záväzný text pre biblický rodokmeň je Sväté písmo v preklade SSV na dkc.kbs.sk | Určil vlastník projektu |
| R43 | 28.12.2026 | Abrahám sa narodil v roku 2008 od Adama. Druhý výklad (1948) bude pri ňom v poznámke | Vlastník projektu nechal výber na mne. Rok 2008 vychádza z Gn 11,32 a 12,4 a súhlasí so Sk 7,4 |
| R44 | 28.12.2026 | Verzie 0.13.0 a 0.14.0 sa skúšajú naraz | Určil vlastník projektu |

## 2. Návrhy, ktoré ešte čakajú na schválenie

| # | Návrh | Dôvod |
|---|---|---|
| N6 | Synchronizácia podľa časti 9 | Pokus z 27.12.2026 potvrdil, že jadro vie spojiť dve kópie |
| N7 | „Kde už som hľadal“: pri osobe zoznam kníh, ktoré sú prezreté bez výsledku | Atavia na počítači to má. Mobil tieto údaje zachová, ale neukáže |
| N8 | Prepojenie krstného rodiča alebo svedka s osobou v rodokmeni a na karte časť Pri udalostiach iných osôb | Atavia na počítači to má. V mobile sa zapíše len meno |
| N9 | Vyznačenie časti snímky, kde zápis je | Mobil rámik z počítača ukáže, nakresliť ho zatiaľ nevie |

## 3. Pravidlá pre údaje

1. Pôvodný súbor .rod, .rodx alebo .rodz sa nikdy nemení. Prevod vždy vytvorí nový súbor.
2. Pracovný formát je .atavia, rovnaký ako v počítači. Vlastný formát nezavádzame.
3. Pred každým väčším zásahom a pri otvorení sa robí záloha.
4. Kým nie je hotová synchronizácia (časť 9), jeden rodokmeň sa v rovnakom čase upravuje len na jednom zariadení.
5. Skutočné rodokmene, fotky a heslá nepatria do repozitára so zdrojovým kódom. Skúšame na vzorkách.

6. Aplikácia pracuje s vlastnou kópiou súboru. Rodokmeň s heslom ostáva s heslom aj v kópii.
7. Automatická záloha Androidu do cloudu je vypnutá, údaje ostávajú v zariadení.
8. Pred verziou so zapisovaním musí existovať trvalý podpisový kľúč. Bez neho by aktualizácia vyžadovala odinštalovanie a tým stratu údajov v aplikácii.

9. Každá zmena ide cez jadro Atavie. Pred prvou zmenou po otvorení vznikne záloha, a ak zlyhá, zmena sa nezapíše. Ostáva 10 posledných záloh a po jednej z 30 dní.
10. Formulár posiela jadru celú osobu a mení len to, čo ukazuje. Nesmie potichu stratiť údaj, ktorý nezobrazuje.
11. Aplikácia upozorňuje na zmeny, ktoré ešte nie sú uložené v súbore mimo nej, aj pred odstránením rodokmeňa.
12. Nahradenie novším súborom najprv ukáže, kto v novom súbore chýba, a starší stav odloží medzi zálohy (posledných 5). Ak odloženie zlyhá, nič sa nenahradí. Zmeny z dvoch zariadení aplikácia nespája.
13. Odstránenie osoby vždy žiada potvrdenie a dá sa vrátiť krokom späť.
14. Väčšia fotka sa uloží ako JPG s kvalitou 88 %, menšie JPG a PNG ostanú bez zmeny. Zmenšením sa stratia údaje zo snímky vrátane polohy GPS, malé fotky si ich nechajú.
15. Snímok z tlačidla Odfotiť nejde do galérie. Android ho odloží v priečinku aplikácie a tá ho pri ďalšom spustení zmaže. Kto chce plný originál, odfotí bežným fotoaparátom a pridá z galérie.
16. Portrét je samostatný výrez v pomere 3 : 4. Zmazanie fotky ho nezruší.
17. Strom predkov kreslí vlastnú rodinu osoby, a ak nie je zapísaná, prvú inú (adoptívnu, nevlastnú, pestúnsku). Taký rodič je označený. Predok, ktorý je v rode viackrát, je v strome viackrát.
18. Strom potomkov kreslí osobu s partnermi v spoločnom ráme a čiara k deťom vedie spod druhého rodiča. Posledná generácia je bez partnerov. Najviac 1 500 osôb, pri väčšom počte sa ukáže menej generácií.
19. Po každej zmene rozloženia stromu spustiť `skusky/rozlozenie.mjs` na oboch vzorkách: nič sa nesmie prekrývať ani krížiť.
20. Formulár uložený bez zmeny nesmie nič stratiť. Po každej zmene formulára to `skusky/obrazovky.mjs` overí na všetkých osobách vzorky.
21. Odpojenie príbuzného ruší len väzbu, osoby v rodokmeni ostanú. Dá sa vrátiť krokom späť.
22. Zamknutú osobu nejde upraviť, odpojiť ani odstrániť. Odstránenie stráži aplikácia, jadro to nerobí.
23. Úvodná osoba je uložená v rodokmeni na rovnakom mieste, z akého ju číta Atavia. Vzhľad, písmo a spôsob otvárania sú nastavenia zariadenia a do rodokmeňa nepatria.
24. Filter platí, kým ho človek nezruší alebo neotvorí iný rodokmeň. Vždy je vidieť, čo je zapnuté.
25. Meno svedka alebo krstného rodiča, ktoré človek prepíše, stráca odkaz na osobu v rodokmeni.
26. Zmena, ktorá je pre človeka jedna, sa vracia jedným krokom späť, aj keď ju jadro zapisuje na viac krokov (hromadný zámok, zmena portrétu). Keď niektorý krok zlyhá, vrátia sa všetky.
27. Portrét sa zmenou nikdy nestratí: odloží sa medzi fotky osoby pod názvom Portrét. Natrvalo ho odstráni až odstránenie tejto fotky.
28. Ťuknutie mimo okna znamená „nič nerob“. Okno s rozpísaným textom sa tak nezatvorí.
29. Výsuvný zoznam nie je zastávka pre gesto Späť, prechodom na inú obrazovku z histórie zmizne.
30. Gesto Späť sa vracia po jednotlivých obrazovkách. Šípka na karte ide na zoznam, šípka na zozname na rodokmene.
31. Výročia, časovú os a štatistiky počíta jadro, aplikácia ich len zobrazuje. Odhadnutý rok musí byť na osi vždy rozoznateľný.
32. Pri skrytí žijúcich ostane v exporte len meno, pohlavie a väzby. Text poznámok a fotky zomrelých sa neskrývajú, okno exportu na to upozorní. Žijúci je ten, kto má v rodokmeni označené, že žije.
33. PDF kreslí aplikácia v okne knižnicou jsPDF s vlastnými písmami vo `web/pdf` (pripravuje ich `nastroje/pdf.py`). Strom v PDF používa to isté rozmiestnenie ako strom na obrazovke.
34. GEDCOM vytvára jadro vo verzii 5.5.1. S fotkami vznikne ZIP.
35. Rozmiestnenie stráži skúška `rozmery` na štyroch veľkostiach obrazovky: cieľ na prst aspoň 44 bodov, kontrast písma aspoň 4,5 : 1, žiadny skrátený názov, nič širšie než obrazovka. Hlavná ponuka musí byť vidieť celá bez posúvania.
36. Ikona + pri deťoch patrí k tomu partnerovi, pod ktorým je. Pridanie cez ponuku ⋮ sa na druhého rodiča vždy opýta. Keď osoba nemá rodičov, ponúkne sa otec aj matka.
37. Nebezpečný úkon (odstránenie osoby) je v ponuke oddelený a farebne odlíšený.
38. Skúšobná rodina má pevné kontrolné čísla vo `vzorky/README.md`. Keď sa zmení, treba zmeniť aj ich a skúšku.
39. Podklad mapy sa sťahuje len pre oblasť na obrazovke, s názvom aplikácie v požiadavke, a uchová sa najmenej 7 a najviac 60 dní. Žiadne sťahovanie dopredu ani do zásoby (pravidlá OpenStreetMap, https://operations.osmfoundation.org/policies/tiles/, čítané 27.12.2026).
40. Nápis © prispievatelia OpenStreetMap musí byť na mape vždy vidieť, kým je podklad zapnutý.
41. Z rodokmeňa sa na internet neposiela nič, ani názvy miest. Navigácia dostane len miesto, na ktoré človek sám ťukol.
42. Polohy sa nedopĺňajú samy. Aplikácia navrhne obec zo zoznamu v jadre, človek ju potvrdí a dá sa to vrátiť jedným krokom.
43. Značky na mape nie sú štvorec ani kosoštvorec, tie patria mužovi a žene.
44. Pri približovaní mapy sa poloha každej značky ráta na každej snímke nanovo. Zoskupujú sa až po skončení pohybu.
45. Hrob je miesto pochovania druhu „cintorín“ s vlastnými súradnicami, uložené rovnako ako v Atavii. Spoločný hrob je jedno miesto viacerých osôb. Názov celej obce sa za hrob nesmie použiť, posunula by sa všetkým.
46. Povolenie na polohu zariadenia sa pýta, len keď človek zvolí Som pri hrobe. Poloha ostáva v rodokmeni.
47. Fotka na zistenie polohy sa vyberá cez súbory, nie cez výber fotiek Androidu, ten polohu z fotky odstráni.
48. Do historických udalostí patrí len to, čo má overený dátum a zdroj v časti 6. Udalosti zapísané v Atavii do súboru rodokmeňa sa ukážu tiež.
49. Prameň je celá kniha alebo listina, zápis jedno miesto v nej. Jeden zápis môže dokladať viac údajov aj osôb a jeho oprava platí všade, rovnako ako v Atavii. Zápis musí dokladať aspoň jeden údaj.
50. Zápis sa nedá pridať, odobrať ani zmazať s prameňom pri zamknutej osobe.
51. Odkaz pri prameni sa otvorí v prehliadači a len keď je to webová adresa.
52. Dve osoby sa nikdy nezlúčia samy. Človek ich vidí vedľa seba, zvolí, ktorá ostane, a rozhodne o každom údaji, ktorý sa líši. Zlúčenie je jeden krok Späť. Úvodná osoba prejde na tú, ktorá ostala.
53. Skúška obrazoviek pri každom texte stráži, či sa na obrazovke neobjaví prázdna hodnota z programu (undefined, null a podobne).

### Vzhľad (od 0.7.0)

- Námet: krížiková výšivka. Ľanové plátno, červená a čierna niť, v tmavom režime tmavé plátno a svetlá niť.
- Nepoužívať modrú, tyrkysovú, zelenú a jantárovú: patria appkám HomeEnergies, BločekQR a Meniny.
- Písma sú pribalené: Brygada 1918 na mená a nadpisy, Alegreya Sans na údaje. Obe pod licenciou OFL.
- Muž je čierny štvorec, žena červený kosoštvorec. Rozlíšenie nikdy nesmie stáť len na farbe.
- Popis údaja je tučný a červený (`--popis`), údaj obyčajný vo farbe bežného písma.
- Červená značí niť, popisy a výber, hlavné tlačidlá sú čierne. Rohy najviac 4 body.
- Ikony v aplikácii sú vlastné, v `web/ikony.js`: jeden rovný ťah, hranaté konce, mriežka 24 × 24. Tlačidlo len s ikonou musí mať názov pre čítačku obrazovky.
- Vzor, stehy a ikonu vyrába `nastroje/vzor.py`. Vzor je vlastný.

### Podpis

- Trvalý kľúč je v súbore podpisovy-kluc.txt. Má ho vlastník projektu a je v GitHube ako tajomstvo PODPIS_KLUC. Do repozitára nepatrí.
- Kto stratí kľúč, nevydá aktualizáciu. Kto ho získa, vie vydať falošnú.
- Odtlačok správneho kľúča je v `podpis.sha256`, zostavenie ho kontroluje. Bez kľúča sa APK nezverejní.

## 4. Licencia

- Atavia 2 je pod GPL-3.0-or-later. Náš program, ktorý z nej vychádza, bude pod rovnakou licenciou, a to aj po prechode na C, kým obsahuje jej jadro.
- Kto z rodiny dostane aplikáciu, musí mať možnosť získať aj zdrojový kód.
- Zachovať autorstvo: Martin "Nethar" Doležal. Naše zmeny označiť s dátumom.
- Aplikácia v časti O programe uvádza autora jadra, licenciu, vylúčenie záruky, odkaz na zdrojový kód a texty licencií všetkých súčastí.
- Po každej zmene knižníc spustiť `nastroje/licencie.py`, ktorý texty zostaví nanovo.
- Ku každému zverejnenému APK musí byť na GitHube presne ten zdrojový kód, z ktorého vzniklo.
- Zemepisné údaje: GeoNames, CC BY 4.0. Podklad mapy: OpenStreetMap, ODbL.

## 5. Etapy

| Etapa | Obsah | Hotové, keď |
|---|---|---|
| E0 | Overenie prevodu a zápisu na vzorkách | Splnené 27.12.2026 |
| E1 | Prvé APK: otvorí súbor, zoznam a hľadanie osôb, karta osoby | Karel IV: 305 osôb, Antika: 203 osôb priamo na telefóne. Splnené 27.12.2026 |
| E2 | Zápis: úprava osoby, pridanie rodiča, partnera, dieťaťa, Späť, súbor pre počítač | Zmena z mobilu je viditeľná v počítači a naopak. Splnené 27.12.2026 |
| E3 | Fotky a fotenie dokumentov | Splnené 27.12.2026 |
| E4 | Strom na dotyk | Prechod medzi príbuznými ťuknutím. Splnené 27.12.2026 |
| E5 | Úplné úpravy, väzby, filtre, nastavenia (0.8.0), zámky a karta (0.8.1) | Všetko okrem prameňov sa dá zapísať v mobile. Vydané, skúšky vlastníka projektu po 0.11.0 sedia |
| E6 | Výročia, časová os, štatistiky (0.9.0) | Počty súhlasia s Ataviou na počítači. Vydané, porovnanie s počítačom vlastník projektu výslovne nepotvrdil |
| E7 | Export do GEDCOM a PDF (0.10.0) | GEDCOM z aplikácie otvorí iný program s rovnakým počtom osôb. Vydané, iný program neoverený |
| E8 | Mapa miest z rodokmeňa, otvorenie miesta v navigácii (0.12.0) | Ťuknutie na miesto otvorí navigáciu na správnom mieste. Potvrdené vlastníkom projektu 27.12.2026 |
| E8b | Historické udalosti na osi, hrob s polohou, oprava mapy (0.13.0) | Počas 1. svetovej vojny žilo zo Skúšobnej rodiny 8 osôb. Skúšobná fotka dá polohu 49.43500, 18.78890. Čaká na skúšku |
| E9 | Pramene a zlúčenie zdvojených osôb (0.14.0) | Zápis z mobilu je vidieť v Atavii na počítači pri tých istých údajoch. Druhý Ján Vzorkovský (1897, Čadca) sa nájde so zhodou 90 % a po zlúčení je osôb znova 26. Čaká na skúšku |
| E10 | Biblický rodokmeň, 1. časť: priama línia Adam až Ježiš s manželkami a súrodencami (časť 10) | Každá osoba má odkaz na verš, Noe má rok 1056 a potopa 1656 od Adama |
| E11 | Biblický rodokmeň, 2. časť: ostatné osoby vrátane kníh navyše. Pápeži ako samostatný súbor | Až po schválení E10 |
| Plán | Synchronizácia cez Disk Google (časť 9) | Zmeny z telefónu a tabletu sú po dvoch synchronizáciách v oboch |

## 6. Kontrolné čísla

Zdroj: vzorky karelIV.zip a antika.zip. Sú to databázy .rodz s príponou .zip.

| Údaj | Karel IV | Antika |
|---|---|---|
| Osoby | 305 | 203 |
| Rodiny po prevode | 154 | 101 |
| Zapísané partnerstvá v pôvodnom súbore | 124 | 37 |
| Väzby dieťa a rodič | 362 | 173 |
| Fotky / portréty | 44 / 24 | 0 / 0 |
| Skupiny | 7 | 0 |
| Poznámky | 99 | 0 |
| Známe dátumy narodenia / úmrtia | 195 / 265 | 0 / 0 |

Rodín je viac než partnerstiev, lebo Atavia vytvorí rodinu aj deťom rodičov bez zapísaného zväzku.
Otáznik namiesto dátumu narodenia, úmrtia alebo svadby Atavia prevedie na prázdny údaj.

Kontrolná osoba: Karel IV. (13.5.1316 – 29.11.1378), 11 detí, 4 manželky, 10 fotiek.

### Zdroje historických udalostí

Základných 22 udalostí a ich dátumy sú prevzaté z Atavie 2.1.26. Doplnené udalosti, zdroje čítané 27.12.2026:

| Udalosť | Zdroj |
|---|---|
| Cyril a Metod 863, Univerzita Karlova 1348, husitské vojny 1419 až 1436, Moháč 1526, tolerančný patent 1781, vyrovnanie 1867 | Pedagogická fakulta UK, významná historická data českých dějin (pages.pedf.cuni.cz) |
| Uhorské kráľovstvo 1000, Štúrova slovenčina 1843, Matica slovenská 1863, Slovenský štát 14.3.1939, SNP 29.8.1944, Európska únia 1.5.2004, euro 1.1.2009 | slovakia.travel, prehľad dôležitých historických udalostí |
| Vpád Tatárov 1241 až 1242 | Vojenský historický ústav (vhu.sk), Wikipedia: First Mongol invasion of Hungary |
| Rákociho povstanie 1703 až 1711, Satmársky mier 30.4.1711 | SAV, Historický časopis 3/2018; Vojenský historický ústav |
| Tereziánsky urbár 1767 | Zborník Právnickej fakulty Nový Sad 2023 |
| Zrušenie poddanstva v Uhorsku 11.4.1848 (aprílové zákony) | Wikipedia: April Laws |
| Cholera v Uhorsku 1872 až 1873 | Historický časopis 3/2024 |
| Vysťahovalectvo do Ameriky od roku 1873 | M. M. Stolárik, Žilinská univerzita 2015. Koniec 1914 je začiatok vojny |
| Menová reforma 1.6.1953 | Zákon 41/1953 Zb. (slov-lex.sk) |
| Pandémia covidu 11.3.2020 až 5.5.2023 | ECDC, WHO |

Deň bitky pri Moháči (29.8.1526) a koniec SNP (28.10.1944) sú doplnené zo všeobecne známych údajov, zdroj potvrdzuje august 1526 a noc z 27. na 28.10.1944.

## 7. Overené a neoverené

Overené 27.12.2026 na Linuxe:
- prevod oboch vzoriek bez upozornení, uloženie a znovuotvorenie bez rozdielu,
- mená, väzby na rodičov, známe dátumy, zamestnania, skupiny a počty poznámok súhlasia s pôvodným súborom,
- všetkých 68 obrázkov vzorky Karel IV je bajt po bajte zhodných,
- pridanie dieťaťa, znovuotvorenie, zmazanie, Späť a Znova fungujú.

Aplikácia 0.1.0, overené 27.12.2026 na Linuxe v rozmere telefónu a tabletu:
- otvorenie vzorky Karel IV, hľadanie, karta, portréty, prepínanie osôb, Späť,
- 3 vlastné skúšky na vymyslenej rodine: prevod a znovuotvorenie, heslo, poškodený a cudzí súbor.

Aplikácia 0.2.0, overené 27.12.2026:
- 5 skúšok na vymyslenej rodine vrátane záloh, hesla a uloženia súboru,
- zápis všetkých 508 osôb oboch vzoriek bez zmeny: nestratil sa žiadny údaj. Jadro len odreže prázdne medzery na konci poznámok a označí prvé povolanie, bydlisko a podobne za hlavné,
- celé zapisovanie preklikané v Chrome v rozmere telefónu a tabletu (`skusky/obrazovky.mjs`),
- uložený súbor otvorili nástroje pôvodnej Atavie 2.1.26 bez chyby.

Aplikácia 0.3.0, overené 27.12.2026: 8 skúšok na vymyslenej rodine a celé ovládanie v Chrome vrátane mazania a nahradenia.

Overené na telefóne a tablete 27.12.2026 (vlastník projektu): verzia 0.2.0, zápis, uloženie súboru a klávesnica.

Overené 27.12.2026 (vlastník projektu): verzia 0.3.0 vrátane aktualizácie bez odinštalovania, mazania, nahradenia a prenosu s Ataviou na počítači.

Aplikácia 0.4.0, overené 27.12.2026: 9 skúšok na vymyslenej rodine a ovládanie fotiek v Chrome vrátane priblíženia dvoma prstami, zmenšenia 3 000 × 4 000 na 1 875 × 2 500 a výrezu portrétu.

Overené 27.12.2026 (vlastník projektu): verzia 0.4.0 vrátane galérie, fotoaparátu, portrétu a čitateľnosti drobného textu po zmenšení.

Aplikácia 0.5.0, overené 27.12.2026: 10 skúšok na vymyslenej rodine a ovládanie stromu v Chrome. Karel IV má v 3 generáciách 7 osôb a v 5 generáciách 18 osôb, zhodne s pôvodným súborom.

Overené 27.12.2026 (vlastník projektu): verzia 0.5.0 na telefóne aj tablete, vlastný rodokmeň s 235 osobami a približne 40 MB.

Aplikácia 0.6.0, overené 27.12.2026: 11 skúšok na vymyslenej rodine, 4 064 stromov z oboch vzoriek bez prekrytia a bez krížení čiar. Karel IV má 11 detí a v 3 generáciách je ich s ním 14, zhodne s pôvodným súborom.

Overené 27.12.2026 (vlastník projektu): verzia 0.6.0, potomkovia vo vlastnom rodokmeni zbežne, nie všetkých viac než 200 osôb.

Aplikácia 0.7.0, overené 27.12.2026: všetky skúšky v svetlom aj tmavom režime, telefón aj tablet.

Overené 27.12.2026 (vlastník projektu): vzhľad verzie 0.7.0.

Aplikácia 0.8.0, overené 27.12.2026: 12 skúšok na vymyslenej rodine. Všetkých 305 osôb vzorky Karel IV uložených formulárom bez zmeny, rozdielov 0. Filtre na vzorke Karel IV: ženy 131, bez oboch rodičov 104, bez fotky 263, miesto Praha 44, zhodne s počtami z kariet. Celé ovládanie v Chrome v svetlom aj tmavom režime.

Aplikácia 0.8.1, overené 27.12.2026: 14 skúšok na vymyslenej rodine vrátane hromadného zámku a odobratia portrétu. Karta, skoky na časti a výsuvný zoznam v Chrome v rozmeroch 360 × 780 a 800 × 1280, svetlý aj tmavý vzhľad.

Aplikácia 0.9.0, overené 27.12.2026: 15 skúšok na vymyslenej rodine a celé ovládanie v Chrome, svetlý aj tmavý vzhľad. Karel IV: 305 osôb, 174 mužov, 131 žien, 154 rodín, 121 manželstiev, 22 generácií, 79 miest, na časovej osi 286 osôb a 19 bez dátumov.

Aplikácia 0.10.0, overené 27.12.2026: 16 skúšok na vymyslenej rodine a celé ovládanie v Chrome. GEDCOM zo vzorky Karel IV s jednou pridanou žijúcou osobou má 306 osôb, jej dátum narodenia sa pri skrytí do GEDCOM ani PDF nedostal. PDF sa kontroluje čítaním textu späť zo súboru.

Potvrdené vlastníkom projektu 27.12.2026: skúška 0.10.0 sedí.

Aplikácia 0.11.0, overené 27.12.2026: 17 skúšok, z toho jedna na kontrolných číslach skúšobnej rodiny (26 osôb, 14 žijúcich, 6 generácií, 6 výročí za 30 dní). Rozmery premerané na 360 × 740, 412 × 892, 800 × 1280 a 1280 × 800, svetlý aj tmavý vzhľad.

Potvrdené vlastníkom projektu 27.12.2026: skúška 0.11.0 sedí.

Aplikácia 0.12.0, overené 27.12.2026: 19 skúšok na vymyslenej rodine a celé ovládanie v Chrome, svetlý aj tmavý vzhľad. Skúšobná rodina má na mape 12 miest a 1 bez polohy (Halič), Čadca má 5 osôb a 9 udalostí. Značka je na bode vypočítanom zo súradníc. Podklad v prehliadači je náhradný, skutočný server sa skúša pri zostavení na GitHube.

Potvrdené vlastníkom projektu 27.12.2026: čísla skúšky 0.12.0 sedia. Hlásená chyba: značky na mape pri približovaní uskočili a vrátili sa.

Aplikácia 0.13.0, overené 27.12.2026: chyba mapy zopakovaná v skúške (starý kód: značka uskočila až o 1 931 bodov, nový: menej než 1,5). 22 skúšok na vymyslenej rodine a celé ovládanie v Chrome, svetlý aj tmavý vzhľad. Poloha zariadenia je v prehliadači náhradná.

Aplikácia 0.14.0, overené 28.12.2026: 25 skúšok na vymyslenej rodine a celé ovládanie v Chrome, svetlý aj tmavý vzhľad, na 4 veľkostiach obrazovky. Zápis pri troch osobách sa opraví aj odstráni naraz, kniha v rodokmeni ostane. Zlúčená osoba má rodičov, partnerov, deti aj fotky, krok späť vráti obe osoby do pôvodného stavu bez rozdielu.

Zistené 28.12.2026: v 0.13.0 mala každá ponuka pod nadpisom cudzie slovo undefined. Opravené v 0.14.0, odvtedy to stráži skúška (pravidlo 53).

Neoverené:
- otvorenie odkazu na snímku a pridanie snímky zápisu na skutočnom zariadení,
- zápis z prameňa pridaný v mobile a otvorený v Atavii pre Windows,
- zistenie polohy zariadenia a povolenie naň na skutočnom zariadení,
- poloha z fotky vybranej na skutočnom zariadení,
- načítanie GEDCOM v inom rodokmeňovom programe,
- väčšie písmo a vzhľad opačný než má zariadenie na skutočnom zariadení,
- prevod stromov uložených v pôvodnom programe,
- tablety a telefóny s 32-bitovým systémom, prvé APK je len pre 64-bitové,
- rýchlosť pri rodokmeni s tisíckami osôb.

## 8. Pokus so spájaním (27.12.2026)

Dve kópie vzorky Karel IV: v A pridané dieťa, v B pridané iné dieťa a odstránená Ida Babenberská.
- Jadro (`merge_proposal`, `merge_from`) spoznalo 304 z 305 osôb podľa ID a spojilo kópie za 0,1 s (skúšobné zostavenie na počítači).
- Obe pridané deti ostali, hoci obe mali číslo 306. Fotky sa nezdvojili, chybné odkazy 0.
- Odstránená osoba sa vrátila. Jadro bez pôvodného stavu nevie, že ju niekto zmazal zámerne.

### Mapa v Atavii pre Windows (zistené zo zdrojového kódu 2.1.26, 27.12.2026)

- Podklad sú dlaždice OpenStreetMap z internetu, predvolene zapnuté, dajú sa vypnúť. Sťahuje sa len obrázok mapy podľa čísla dlaždice, z rodokmeňa nič. Prezreté oblasti sa uchovajú 30 dní a fungujú aj bez internetu.
- Polohy obcí dopĺňa zoznam obcí ČR a SR v jadre, bez internetu.
- Špendlík pri mieste otvorí Mapy.com v prehliadači.
- Pre telefón treba dodržať pravidlá OpenStreetMap: vlastný názov aplikácie v požiadavke, ukladanie stiahnutých častí, žiadne hromadné sťahovanie, uvedený zdroj.

## 9. Plán synchronizácie (návrh, len telefón a tablet)

Podľa HomeEnergies (M7b) a BločekQR (časti 28 a 29):
1. Spoločný súbor `.atavia` na Disku Google vyberie človek systémovým oknom. Aplikácia si nechá trvalý prístup, sieť sama nepoužíva. Do manifestu patrí `DOCUMENTS_PROVIDER`, inak prístup po aktualizácii zanikne (chyba HomeEnergies 0.9.1).
2. Každé zariadenie si pamätá stav z poslednej synchronizácie. Porovnaním s ním zistí, čo sa zmenilo tu a čo inde.
3. Zmena len na jednej strane sa prevezme sama vrátane zmazania. Pred zápisom sa spraví záloha.
4. Rovnaký údaj zmenený na oboch stranách: rozhodne človek. Pri rodokmeni sa nemá stratiť zistený údaj len preto, že je starší.
5. Osoba na jednej strane zmazaná a na druhej upravená ostane a aplikácia upozorní.
6. Krok 1 ručne tlačidlom, krok 2 sám pri otvorení a zatvorení, až keď krok 1 prejde na telefóne a tablete.

Rozdelenie na časti (R18): fotky tvoria väčšinu súboru a menia sa zriedka. Vzorka Karel IV má 5,4 MB, z toho obrázky 4,6 MB. Údaje bez obrázkov majú 0,7 MB, zbalené 0,2 MB (merané 27.12.2026).
- Časť s údajmi sa prenáša pri každej zmene, obrázky len vtedy, keď pribudnú.
- Každá časť má kontrolný súčet. Časti sa prevezmú iba spolu, polovičný prenos sa zahodí.
- Neoverené: či Disk Google dovolí aplikácii vybrať celý priečinok. Ak nie, bude pevný počet súborov, ktoré človek vyberie raz.
- Rodokmeň s heslom musí ostať šifrovaný aj v častiach.

Program pre Windows sa synchronizácie nezúčastní (R17). Z počítača a doň ide súbor ako doteraz: Uložiť súbor a Nahradiť novším súborom.

## 10. Plán: biblický rodokmeň

Podklad: databáza Theographic (github.com/robertrouse/theographic-bible-metadata, CC BY-SA 4.0), stiahnutá a spočítaná 28.12.2026: 3 068 osôb, 1 600 má zapísaného rodiča, 66 kníh. Vychádza z Biblie kráľa Jakuba, preto sa berie len ako náčrt.

Záväzný text: https://dkc.kbs.sk, preklad SSV (stránka ponúka aj Novu Vulgatu). Má 73 kníh, 46 starozákonných a 27 novozákonných. Text veršov sa neopisuje, do rodokmeňa ide len meno, údaj a odkaz.

Odkaz na verš ako prameň: názov „Sväté písmo, SSV“, strana „Lk 3,33“, adresa `https://dkc.kbs.sk/dkc.php?in=Lk3,33#lk_3_33`. Rozsah `?in=Lk3,23-38` ukáže len vybrané verše, jeden verš celú kapitolu.

Čo sa líši od podkladu (všetko overené v SSV 28.12.2026):

1. Knihy navyše: Tobiáš, Judita, 1. a 2. Machabejcov, Múdrosť, Sirachovec, Baruch, dodatky k Ester a Danielovi. Podklad z nich nemá nikoho. Tob 1,1–9 dáva 10 príbuzných osôb, Jdt 8,1 predkov Judity až po Izraela (15 mien), 1 Mach 2,1–5 otca, starého otca a piatich synov Matatiáša.
2. Lk 3,33: medzi Aminadabom a Ezromom sú Admin a Arni. Podklad má len Arama. Rút 4,19 a Mt 1,3–4 majú Arama aj v SSV.
3. Dvaja otcovia, zapíšu sa obaja, druhý ako ďalší rodičia s vysvetlením:
   - Jozef: Jakub (Mt 1,16) a Heli (Lk 3,23),
   - Salatiel: Jechoniáš (Mt 1,12; 1 Krn 3,17) a Néri (Lk 3,27),
   - Zorobábel: Salatiel (Mt 1,12; Lk 3,27) a Fadaiáš (1 Krn 3,19).
4. Číslovanie: Léviho rodokmeň je 1 Krn 5,27–41, v podklade 1 Krn 6,1–15.
5. Tá istá osoba má v rôznych knihách iný tvar mena (Izai a Jesse, Ezron a Ezrom, Faleg a Fálek). Hlavné meno je starozákonné, ostatné sa zapíšu ako ďalšie meno.

Roky od Adama priamo z textu (Gn 5; 7,6; 11,10–26):

| Udalosť | Rok |
|---|---|
| Set, Enos, Kainan, Malaleel | 130, 235, 325, 395 |
| Jared, Henoch, Matuzalem, Lamech | 460, 622, 687, 874 |
| Noe, potopa | 1056, 1656 |
| Arfaxad, Sale, Heber, Faleg, Reu | 1658, 1693, 1723, 1757, 1787 |
| Sarug, Nachor, Táre | 1819, 1849, 1878 |
| Abrahám | 2008 (R43) |

Po Abrahámovi sa roky zapíšu ako „okolo“ a s menom použitej chronológie.

## 11. História dokumentu

- 0.22 (28.12.2026): rozhodnutie R44, návrhy N7 až N9, pravidlá 49 až 53, etapa E9, verzia 0.14.0.
- 0.21 (28.12.2026): rozhodnutie R43, rok narodenia Abraháma.
- 0.20 (28.12.2026): rozhodnutie R42, časť 10 overená v preklade SSV, tabuľka rokov od Adama.
- 0.19 (28.12.2026): rozhodnutia R40 a R41, etapy E10 a E11, plán biblického rodokmeňa v časti 10.
- 0.18 (27.12.2026): rozhodnutia R36 až R39, pravidlá 44 až 48, zdroje historických udalostí, verzia 0.13.0.
- 0.17 (27.12.2026): rozhodnutia R32 až R35, pravidlo 36 zmenené, 39 až 43 nové, verzia 0.12.0.
- 0.16 (27.12.2026): rozhodnutia R29 až R31, pravidlá 35 až 38, zistenia o mape v Atavii pre Windows, verzia 0.11.0.
- 0.15 (27.12.2026): rozhodnutia R27 a R28, pravidlá 32 až 34, verzia 0.10.0.
- 0.14 (27.12.2026): rozhodnutia R24 až R26, pravidlá 26 a 27 zmenené, 30 a 31 nové, verzia 0.9.0.
- 0.13 (27.12.2026): rozhodnutia R21 až R23, pravidlá 26 až 29, verzia 0.8.1.
- 0.12 (27.12.2026): rozhodnutia R16 až R20, pravidlá 20 až 25, nové poradie etáp, synchronizácia len pre telefón a tablet a rozdelenie na časti, verzia 0.8.0.
- 0.11 (27.12.2026): rozhodnutia R14 a R15, vzhľad 0.7.0, pokus so spájaním, plán synchronizácie. Opravené tvrdenie, že zmeny z dvoch zariadení sa spojiť nedajú.
- 0.10 (27.12.2026): pravidlá 18 a 19, verzia 0.6.0.
- 0.9 (27.12.2026): rozhodnutie R13, pravidlo 17, verzia 0.5.0.
- 0.8 (27.12.2026): rozhodnutia R11 a R12, pravidlá 14 až 16, verzia 0.4.0.
- 0.7 (27.12.2026): rozhodnutie R10, pravidlá 12 a 13, verzia 0.3.0.
- 0.6 (27.12.2026): vydaná verzia 0.2.0 s trvalým podpisom, commit 8b904e0.
- 0.5 (27.12.2026): zapisovanie vo verzii 0.2.0, pravidlá 9 až 11, podpis.
- 0.4 (27.12.2026): prvé APK zostavené z commitu 08b5d73, dočasný podpis.
- 0.3 (27.12.2026): rozhodnutia R8 a R9, podrobnejšie licenčné pravidlá.
- 0.2 (27.12.2026): rozhodnutia R4 až R7, pravidlá 6 až 8, stav aplikácie 0.1.0.
- 0.1 (27.12.2026): založenie, rozhodnutia R1 až R3, výsledky E0.
