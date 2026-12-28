//! Knižnica rodokmeňov uložených v aplikácii. Nezávisí od okna ani od Androidu,
//! preto sa dá celá skúšať bežnými testami.
//!
//! Vybraný súbor sa nikdy nemení: aplikácia si z neho urobí vlastnú kópiu `.atavia`.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use atavia_core::calendar::anniversaries::{Anniversary, AnniversaryFilter};
use atavia_core::calendar::{TreeStatistics, Ymd};
use atavia_core::gedcom::{GedcomExport, GedcomExportOptions, GedcomVersion};
use atavia_core::legacy::LegacyError;
use atavia_core::media::{MediaEdit, MediaItem, NewMedia, PortraitChange};
use atavia_core::model::ChildRelation;
use atavia_core::places::gazetteer::{CoordinateItem, CoordinateProposal};
use atavia_core::places::map::MapData;
use atavia_core::safety::{BackupInfo, Backups};
use atavia_core::search::groups::GroupFill;
use atavia_core::timeline::TimelineData;
use atavia_core::{
    EventData, HistoryState, ImportError, PersonCard, PersonData, PersonRef, PersonSummary,
    Relative, RelativeSource, Store, StoreError, UnionKind,
};
use serde::{Deserialize, Serialize};

pub mod hrob;
pub mod pramene;
pub mod zluc;

/// Čo sa má oknu povedať. `HesloTreba` a `HesloZle` nie sú poruchy, okno si vypýta heslo.
#[derive(Debug, Serialize, PartialEq)]
#[serde(tag = "druh", content = "text")]
pub enum Chyba {
    HesloTreba,
    HesloZle,
    Ina(String),
}

impl From<StoreError> for Chyba {
    fn from(e: StoreError) -> Self {
        match e {
            StoreError::PasswordRequired => Chyba::HesloTreba,
            StoreError::WrongPassword => Chyba::HesloZle,
            e => Chyba::Ina(e.to_string()),
        }
    }
}

impl From<ImportError> for Chyba {
    fn from(e: ImportError) -> Self {
        match e {
            ImportError::Store(e) => e.into(),
            ImportError::Legacy(LegacyError::PasswordRequired) => Chyba::HesloTreba,
            ImportError::Legacy(LegacyError::WrongPassword) => Chyba::HesloZle,
            ImportError::Legacy(e) => Chyba::Ina(e.to_string()),
        }
    }
}

impl From<std::io::Error> for Chyba {
    fn from(e: std::io::Error) -> Self {
        Chyba::Ina(format!("Práca so súborom zlyhala: {e}"))
    }
}

/// Riadok úvodnej obrazovky.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Strom {
    pub id: u32,
    pub nazov: String,
    pub osob: i64,
    pub heslo: bool,
    /// Kedy rodokmeň pribudol do aplikácie (sekundy od roku 1970, 0 = nevedno).
    #[serde(default)]
    pub pridany: u64,
    /// Sú v ňom zmeny, ktoré ešte nie sú uložené v súbore mimo aplikácie?
    #[serde(default)]
    pub neulozene: bool,
}

/// Údaje otvoreného rodokmeňa pre zoznam osôb.
#[derive(Debug, Serialize)]
pub struct Otvoreny {
    pub strom: Strom,
    pub osoby: Vec<PersonSummary>,
    /// Úvodná osoba rodokmeňa, inak tá, ktorú mal vybranú pôvodný program.
    pub vybrana: Option<i64>,
    /// Úvodná osoba, ak je nastavená.
    pub uvodna: Option<i64>,
    pub upozornenia: Vec<String>,
}

/// Hotový export na uloženie.
#[derive(Debug, Serialize)]
pub struct Gedcom {
    pub nazov: String,
    #[serde(skip)]
    pub obsah: Vec<u8>,
    pub osob: usize,
    pub rodin: usize,
    pub fotiek: usize,
}

fn zabal(ged: &str, vystup: &GedcomExport) -> zip::result::ZipResult<Vec<u8>> {
    use std::io::Write;
    let mut z = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    let text = zip::write::SimpleFileOptions::default();
    // fotky sú už zbalené, ďalšie balenie by len zdržiavalo
    let fotky = text.compression_method(zip::CompressionMethod::Stored);
    z.start_file(ged, text)?;
    z.write_all(&vystup.bytes())?;
    for (cesta, data) in &vystup.files {
        z.start_file(cesta.replace('\\', "/"), fotky)?;
        z.write_all(data)?;
    }
    Ok(z.finish()?.into_inner())
}

/// Názov použiteľný ako meno súboru, bez prípony.
pub fn nazov_suboru(nazov: &str) -> String {
    let n: String = nazov
        .chars()
        .map(|c| {
            if c.is_control() || "\\/:*?\"<>|".contains(c) {
                '_'
            } else {
                c
            }
        })
        .collect();
    let n = n.trim().trim_matches('.').trim();
    if n.is_empty() { "Rodokmeň" } else { n }.to_string()
}

#[derive(Debug, Serialize)]
pub struct NavrhyPoloh {
    pub navrhy: Vec<CoordinateProposal>,
    /// Číslo a názov miesta, ktoré zoznam obcí nepozná.
    pub nenajdene: Vec<(i64, String)>,
}

/// Viac krokov jadra, ktoré sú pre človeka jedna zmena. Späť a Znova ich prejde naraz.
struct Spojene {
    /// Koľko krokov je v histórii tesne po zmene.
    koniec: usize,
    krokov: usize,
    popis: String,
}

/// Toľko krokov si jadro pamätá najviac.
const KROKOV_V_HISTORII: usize = 500;

/// Názov, pod ktorým sa odobratý portrét odloží medzi fotky.
const PORTRET: &str = "Portrét";

/// Ktorú rodinnú väzbu zrušiť.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Vazba {
    Rodic { dieta: i64, rodina: i64, rodic: i64 },
    Dieta { rodina: i64, dieta: i64 },
    Partner { rodina: i64, osoba: i64 },
}

/// Rodokmeň po zmene: všetko, čo má okno prekresliť.
#[derive(Debug, Serialize)]
pub struct Zmeneny {
    /// Osoba, ktorej sa zmena týkala (pri pridaní tá nová).
    pub osoba: Option<i64>,
    pub strom: Strom,
    pub osoby: Vec<PersonSummary>,
    pub historia: HistoryState,
}

/// Fotka z formulára. Okno ju už zmenšilo a poslalo ako base64.
#[derive(Debug, Deserialize)]
pub struct NovaFotka {
    pub data: String,
    /// `photo` alebo `document`.
    pub druh: String,
    pub nazov: String,
    pub rok: String,
}

/// Osoba v strome predkov aj s rodičmi nad ňou.
#[derive(Debug, Serialize)]
pub struct Predok {
    pub osoba: PersonRef,
    /// Vzťah k dieťaťu pod ňou, ak nie je vlastným rodičom (`adopted`, `step`, `foster`).
    pub vztah: Option<String>,
    pub otec: Option<Box<Predok>>,
    pub matka: Option<Box<Predok>>,
    /// Nad osobou sú ďalší predkovia, ktorí sa už nezobrazujú.
    pub dalsi: bool,
}

/// Osoba v strome potomkov aj s partnermi a deťmi pod ňou.
#[derive(Debug, Serialize)]
pub struct Potomok {
    pub osoba: PersonRef,
    /// Vzťah k osobe nad ním, ak nie je vlastným dieťaťom (`adopted`, `step`, `foster`).
    pub vztah: Option<String>,
    pub zvazky: Vec<Zvazok>,
    /// Pod osobou sú ďalší potomkovia, ktorí sa už nezobrazujú.
    pub dalsi: bool,
}

#[derive(Debug, Serialize)]
pub struct Zvazok {
    pub partner: Option<PersonRef>,
    pub deti: Vec<Potomok>,
}

/// Čo o osobe treba vedieť na filtrovanie a v zozname nie je.
#[derive(Debug, Serialize)]
pub struct PodkladOsoby {
    pub id: i64,
    /// Koľko rodičov má zapísaných v rodine, z ktorej sa kreslia predkovia.
    pub rodicov: usize,
    pub fotka: bool,
    pub neoverene: bool,
    pub miesto_narodenia: bool,
    /// Všetky miesta z udalostí osoby, na hľadanie podľa miesta.
    pub miesta: Vec<String>,
    pub skupiny: Vec<i64>,
}

#[derive(Debug, Serialize)]
pub struct Podklad {
    pub osoby: Vec<PodkladOsoby>,
    pub skupiny: Vec<Skupina>,
}

#[derive(Debug, Serialize)]
pub struct Skupina {
    pub id: i64,
    pub nazov: String,
    pub osob: i64,
}

/// Čím sa novší súbor líši od rodokmeňa, ktorý má nahradiť.
#[derive(Debug, Serialize, PartialEq)]
pub struct Rozdiel {
    /// Osoby, ktoré v novom súbore nie sú. Nahradením by z aplikácie zmizli.
    pub chybaju: Vec<String>,
    pub pribudli: usize,
    /// Osoby s iným menom, narodením alebo úmrtím.
    pub zmenene: usize,
}

struct Praca {
    id: u32,
    store: Store,
    /// Záloha sa robí raz po otvorení, tesne pred prvou zmenou.
    zalohovany: bool,
    spojene: Vec<Spojene>,
}

pub struct Kniznica {
    priecinok: PathBuf,
    otvoreny: Option<Praca>,
}

/// Koľko záloh ostáva: posledných a k tomu po jednej z každého dňa.
const ZALOH_POSLEDNYCH: usize = 10;
const ZALOH_DENNYCH: usize = 30;
/// Väčší strom potomkov by telefón kreslil dlho a nikto by v ňom nič nenašiel.
const NAJVIAC_POTOMKOV: usize = 1500;
/// Stavy odložené pred nahradením; jadro ich samo nemaže.
const ZALOH_NAHRADENI: usize = 5;
const PRED_NAHRADENIM: &str = "pred nahradením";

const CAKA: &str = "caka-na-prevod";

impl Kniznica {
    pub fn nova(priecinok: PathBuf) -> std::io::Result<Self> {
        std::fs::create_dir_all(&priecinok)?;
        Ok(Self {
            priecinok,
            otvoreny: None,
        })
    }

    fn cesta(&self, id: u32) -> PathBuf {
        self.priecinok.join(format!("{id}.atavia"))
    }

    fn cakajuci(&self) -> PathBuf {
        self.priecinok.join(CAKA)
    }

    fn zoznam_cesta(&self) -> PathBuf {
        self.priecinok.join("zoznam.json")
    }

    /// Nastavenia okna. Knižnica ich len uchováva, význam im dáva okno.
    pub fn nastavenia(&self) -> serde_json::Value {
        std::fs::read(self.priecinok.join("nastavenia.json"))
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_else(|| serde_json::json!({}))
    }

    pub fn uloz_nastavenia(&self, n: &serde_json::Value) -> Result<(), Chyba> {
        let tmp = self.priecinok.join("nastavenia.tmp");
        std::fs::write(&tmp, serde_json::to_vec(n).expect("nastavenia"))?;
        std::fs::rename(&tmp, self.priecinok.join("nastavenia.json"))?;
        Ok(())
    }

    fn nacitaj_zoznam(&self) -> BTreeMap<u32, Strom> {
        std::fs::read(self.zoznam_cesta())
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default()
    }

    fn uloz_zoznam(&self, zoznam: &BTreeMap<u32, Strom>) -> Result<(), Chyba> {
        let tmp = self.priecinok.join("zoznam.tmp");
        std::fs::write(&tmp, serde_json::to_vec(zoznam).expect("zoznam"))?;
        std::fs::rename(&tmp, self.zoznam_cesta())?;
        Ok(())
    }

    /// Rodokmene v aplikácii. Rozhodujú súbory na disku: poškodený alebo stratený
    /// `zoznam.json` nesmie rodokmeň skryť.
    pub fn stromy(&self) -> Vec<Strom> {
        let mut zoznam = self.nacitaj_zoznam();
        let subory: Vec<u32> = std::fs::read_dir(&self.priecinok)
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|e| {
                let meno = e.file_name().into_string().ok()?;
                meno.strip_suffix(".atavia")?.parse().ok()
            })
            .collect();
        let mut von: Vec<Strom> = subory
            .into_iter()
            .map(|id| {
                zoznam.remove(&id).unwrap_or(Strom {
                    id,
                    nazov: format!("Rodokmeň {id}"),
                    osob: 0,
                    heslo: atavia_core::safety::is_encrypted(&self.cesta(id)),
                    pridany: 0,
                    // radšej varovať zbytočne, než nechať zmazať jedinú kópiu
                    neulozene: true,
                })
            })
            .collect();
        von.sort_by_key(|s| s.id);
        von
    }

    /// Odloží obsah vybraného súboru, kým sa neprevedie (môže ešte chýbať heslo).
    pub fn odloz(&self, obsah: &[u8]) -> Result<(), Chyba> {
        std::fs::write(self.cakajuci(), obsah)?;
        Ok(())
    }

    pub fn zahod_odlozeny(&self) {
        let _ = std::fs::remove_file(self.cakajuci());
    }

    /// Prevedie odložený súbor na vlastnú kópiu `.atavia` a otvorí ju.
    pub fn preved(&mut self, heslo: Option<&str>) -> Result<Otvoreny, Chyba> {
        let vysledok = self.preved_subor(heslo);
        // pri chýbajúcom alebo zlom hesle súbor čaká na ďalší pokus
        if !matches!(vysledok, Err(Chyba::HesloTreba | Chyba::HesloZle)) {
            self.zahod_odlozeny();
        }
        vysledok
    }

    fn preved_subor(&mut self, heslo: Option<&str>) -> Result<Otvoreny, Chyba> {
        let zdroj = self.cakajuci();
        let id = self.stromy().last().map_or(1, |s| s.id + 1);
        let ciel = self.cesta(id);
        let hlavicka = hlavicka(&zdroj)?;
        let mut upozornenia = Vec::new();
        let vysledok = if hlavicka.starts_with(b"SQLite format 3\0") {
            // najprv overiť, až potom kopírovať medzi rodokmene
            atavia_core::safety::verify_file_with(&zdroj, None)
                .map_err(Chyba::from)
                .and_then(|()| Ok(std::fs::copy(&zdroj, &ciel).map(|_| ())?))
        } else if je_stary_format(&hlavicka) {
            atavia_core::import_legacy_file(&zdroj, heslo)
                .map_err(Chyba::from)
                .and_then(|(mut store, sprava)| {
                    upozornenia = sprava.warnings;
                    // zaheslovaný rodokmeň ostane zaheslovaný aj v aplikácii
                    if heslo.is_some() {
                        store.set_password(None, heslo)?;
                    }
                    store.save_as(&ciel)?;
                    Ok(())
                })
        } else if atavia_core::safety::is_encrypted(&zdroj) {
            match heslo {
                None => Err(Chyba::HesloTreba),
                Some(_) => atavia_core::safety::verify_file_with(&zdroj, heslo)
                    .map_err(Chyba::from)
                    .and_then(|()| Ok(std::fs::copy(&zdroj, &ciel).map(|_| ())?)),
            }
        } else {
            Err(neznamy())
        };
        match vysledok.and_then(|()| self.otvor(id, heslo)) {
            Ok(mut o) => {
                o.upozornenia = upozornenia;
                Ok(o)
            }
            Err(e) => {
                // nedokončený prevod po sebe nenechá rodokmeň
                self.otvoreny = None;
                let _ = std::fs::remove_file(&ciel);
                Err(e)
            }
        }
    }

    pub fn otvor(&mut self, id: u32, heslo: Option<&str>) -> Result<Otvoreny, Chyba> {
        let cesta = self.cesta(id);
        if !cesta.exists() {
            // inak by databáza na tom mieste založila nový prázdny súbor
            return Err(Chyba::Ina("Rodokmeň sa v aplikácii nenašiel.".into()));
        }
        self.otvoreny = None;
        let store = Store::open_with_password(&cesta, heslo)?;
        self.otvoreny = Some(Praca {
            id,
            store,
            zalohovany: false,
            spojene: Vec::new(),
        });
        self.obsah(id)
    }

    fn obsah(&self, id: u32) -> Result<Otvoreny, Chyba> {
        let store = self.store()?;
        let (strom, osoby) = self.prepis_strom(id, None)?;
        let cislo = |kluc| -> Result<Option<i64>, StoreError> {
            Ok(store.meta(kluc)?.and_then(|v| v.parse().ok()))
        };
        let je = |v: &i64| osoby.iter().any(|o| o.id == *v);
        let uvodna = cislo("home_person")?.filter(je);
        let vybrana = uvodna.or(cislo("active_person")?.filter(je));
        Ok(Otvoreny {
            strom,
            osoby,
            vybrana,
            uvodna,
            upozornenia: Vec::new(),
        })
    }

    /// Zapíše do zoznamu dnešný stav otvoreného rodokmeňa a vráti ho aj s osobami.
    fn prepis_strom(
        &self,
        id: u32,
        neulozene: Option<bool>,
    ) -> Result<(Strom, Vec<PersonSummary>), Chyba> {
        let store = self.store()?;
        let osoby = store.person_summaries()?;
        let nazov = store.tree_info()?.name.trim().to_string();
        let mut zoznam = self.nacitaj_zoznam();
        let stary = zoznam.get(&id);
        let strom = Strom {
            id,
            nazov: if nazov.is_empty() {
                format!("Rodokmeň {id}")
            } else {
                nazov
            },
            osob: osoby.len() as i64,
            heslo: store.has_password(),
            pridany: stary.map_or_else(teraz, |s| s.pridany),
            neulozene: neulozene.unwrap_or(stary.is_some_and(|s| s.neulozene)),
        };
        if stary != Some(&strom) {
            zoznam.insert(id, strom.clone());
            self.uloz_zoznam(&zoznam)?;
        }
        Ok((strom, osoby))
    }

    fn store(&self) -> Result<&Store, Chyba> {
        self.otvoreny
            .as_ref()
            .map(|p| &p.store)
            .ok_or_else(|| Chyba::Ina("Nie je otvorený žiadny rodokmeň.".into()))
    }

    pub fn karta(&self, id: i64) -> Result<PersonCard, Chyba> {
        self.store()?
            .person_card(id)?
            .ok_or_else(|| Chyba::Ina("Osoba sa v rodokmeni nenašla.".into()))
    }

    /// Strom predkov: osoba a najviac `generacii` generácií nad ňou.
    pub fn predkovia(&self, id: i64, generacii: u8) -> Result<Predok, Chyba> {
        let k = self.karta(id)?;
        // kreslí sa vlastná rodina, inak prvá zapísaná (adoptívna, pestúnska)
        let rodina = k
            .parents
            .iter()
            .find(|r| r.relation == "birth")
            .or(k.parents.first());
        let (otec, matka) = rodina.map_or((None, None), |r| (r.father.as_ref(), r.mother.as_ref()));
        let mut predok = Predok {
            osoba: k.person.clone(),
            vztah: None,
            otec: None,
            matka: None,
            dalsi: generacii == 0 && (otec.is_some() || matka.is_some()),
        };
        if let (Some(r), true) = (rodina, generacii > 0) {
            let nad = |o: Option<&PersonRef>, vztah: &str| -> Result<Option<Box<Predok>>, Chyba> {
                let Some(o) = o else { return Ok(None) };
                let mut p = self.predkovia(o.id, generacii - 1)?;
                p.vztah = (vztah != "birth").then(|| vztah.to_string());
                Ok(Some(Box::new(p)))
            };
            predok.otec = nad(otec, &r.father_relation)?;
            predok.matka = nad(matka, &r.mother_relation)?;
        }
        Ok(predok)
    }

    /// Strom potomkov: osoba a najviac `generacii` generácií pod ňou.
    /// Posledná generácia je bez partnerov, aby bol strom užší.
    pub fn potomkovia(&self, id: i64, generacii: u8) -> Result<Potomok, Chyba> {
        self.potomok(id, generacii, &mut 0)
    }

    fn potomok(&self, id: i64, generacii: u8, pocet: &mut usize) -> Result<Potomok, Chyba> {
        *pocet += 1;
        if *pocet > NAJVIAC_POTOMKOV {
            return Err(Chyba::Ina(format!(
                "Potomkov je viac než {NAJVIAC_POTOMKOV}. Zníž počet generácií."
            )));
        }
        let k = self.karta(id)?;
        let mut potomok = Potomok {
            osoba: k.person,
            vztah: None,
            zvazky: Vec::new(),
            dalsi: generacii == 0 && k.unions.iter().any(|z| !z.children.is_empty()),
        };
        if generacii > 0 {
            for z in k.unions {
                let mut deti = Vec::new();
                for d in &z.children {
                    let mut p = self.potomok(d.id, generacii - 1, pocet)?;
                    p.vztah = z
                        .child_relations
                        .get(&d.id)
                        .filter(|v| *v != "birth")
                        .cloned();
                    deti.push(p);
                }
                if z.partner.is_some() || !deti.is_empty() {
                    potomok.zvazky.push(Zvazok {
                        partner: z.partner,
                        deti,
                    });
                }
            }
        }
        Ok(potomok)
    }

    /// Obrázok otvoreného rodokmeňa: typ súboru a obsah.
    pub fn obrazok(&self, strom: u32, id: i64) -> Option<(String, Vec<u8>)> {
        let praca = self.otvoreny.as_ref().filter(|p| p.id == strom)?;
        let m = praca.store.media_content(id).ok()??;
        Some((m.file_type, m.data))
    }

    pub fn miesta(&self) -> Result<Vec<String>, Chyba> {
        Ok(self.store()?.place_names()?)
    }

    pub fn skupiny(&self) -> Result<Vec<Skupina>, Chyba> {
        Ok(self
            .store()?
            .groups()?
            .into_iter()
            .map(|g| Skupina {
                id: g.id,
                nazov: g.name,
                osob: g.members as i64,
            })
            .collect())
    }

    /// Údaje na filtre. Číta karty všetkých osôb, preto si ich okno pýta, až keď ich treba.
    pub fn podklad(&self) -> Result<Podklad, Chyba> {
        let store = self.store()?;
        let mut osoby = Vec::new();
        for o in store.person_summaries()? {
            let Some(k) = store.person_card(o.id)? else {
                continue;
            };
            let rodina = k
                .parents
                .iter()
                .find(|r| r.relation == "birth")
                .or(k.parents.first());
            let zvazky = || k.unions.iter().flat_map(|z| &z.events);
            let mut miesta: Vec<String> = k
                .events
                .iter()
                .chain(zvazky())
                .map(|u| u.place.clone())
                .filter(|m| !m.is_empty())
                .collect();
            miesta.sort();
            miesta.dedup();
            osoby.push(PodkladOsoby {
                id: o.id,
                rodicov: rodina.map_or(0, |r| {
                    usize::from(r.father.is_some()) + usize::from(r.mother.is_some())
                }),
                fotka: k.person.portrait.is_some() || k.media.iter().any(|m| m.kind == "photo"),
                neoverene: k.events.iter().chain(zvazky()).any(|u| u.unverified),
                miesto_narodenia: k
                    .events
                    .iter()
                    .any(|u| u.kind == "birth" && !u.place.is_empty()),
                miesta,
                skupiny: k.group_ids,
            });
        }
        Ok(Podklad {
            osoby,
            skupiny: self.skupiny()?,
        })
    }

    /// Názvy vlastných údajov 1 až 5, prázdne = nepomenovaný.
    pub fn vlastne_udaje(&self) -> Result<Vec<String>, Chyba> {
        Ok(self.store()?.custom_labels()?)
    }

    pub fn historia(&self) -> Result<HistoryState, Chyba> {
        let store = self.store()?;
        let mut h = store.history_state();
        let spojene = &self.otvoreny.as_ref().expect("otvorený rodokmeň").spojene;
        if !spojene.is_empty() {
            let krokov = store.history_list().done.len();
            if let Some(x) = spojene.iter().find(|x| x.koniec == krokov) {
                h.undo = Some(x.popis.clone());
            }
            if let Some(x) = spojene.iter().find(|x| x.koniec - x.krokov == krokov) {
                h.redo = Some(x.popis.clone());
            }
        }
        Ok(h)
    }

    /// Koľko osôb je zamknutých.
    pub fn zamknutych(&self) -> Result<usize, Chyba> {
        let store = self.store()?;
        let mut n = 0;
        for o in store.person_summaries()? {
            n += usize::from(store.is_locked(o.id)?);
        }
        Ok(n)
    }

    /// Zamkne alebo odomkne všetky osoby. Jadro to vie len pre skupinu, preto vznikne
    /// dočasná skupina so všetkými osobami a hneď zanikne. Pre človeka je to jeden krok.
    pub fn zamkni_vsetky(&mut self, zamknut: bool) -> Result<Zmeneny, Chyba> {
        let osob = self.store()?.person_summaries()?.len();
        if self.zamknutych()? == if zamknut { osob } else { 0 } {
            return Err(Chyba::Ina("Nie je čo zmeniť.".into()));
        }
        let popis = if zamknut {
            "Zamknutie všetkých osôb"
        } else {
            "Odomknutie všetkých osôb"
        };
        self.zmen_spolu(popis, |s| {
            let g = s.create_group(popis)?;
            s.fill_group(g, &GroupFill::Invert)?;
            s.set_group_locked(g, zamknut)?;
            s.delete_group(g).map(|()| None)
        })
    }

    /// Každá zmena ide tadiaľto: najprv záloha, potom zápis cez jadro, ktoré si krok
    /// zapamätá pre Späť. Jadro zapisuje na disk hneď.
    fn zmen(
        &mut self,
        zmena: impl FnOnce(&mut Store) -> Result<Option<i64>, StoreError>,
    ) -> Result<Zmeneny, Chyba> {
        let praca = self
            .otvoreny
            .as_ref()
            .ok_or_else(|| Chyba::Ina("Nie je otvorený žiadny rodokmeň.".into()))?;
        let id = praca.id;
        if !praca.zalohovany {
            self.zalohy_stromu(id)
                .create_from_file(
                    &self.cesta(id),
                    praca.store.password(),
                    ZALOH_POSLEDNYCH,
                    ZALOH_DENNYCH,
                )
                .map_err(|e| {
                    Chyba::Ina(format!("Zmena sa nezapísala, lebo zlyhala záloha: {e}"))
                })?;
        }
        let praca = self.otvoreny.as_mut().expect("otvorený rodokmeň");
        praca.zalohovany = true;
        let pred = praca.store.history_list().done.len();
        let osoba = zmena(&mut praca.store)?;
        let po = praca.store.history_list().done.len();
        if po >= KROKOV_V_HISTORII {
            // jadro začína zahadzovať najstaršie kroky, poradie by prestalo sedieť
            praca.spojene.clear();
        } else if po != pred {
            // nová zmena zahodila vrátené kroky
            praca.spojene.retain(|x| x.koniec <= pred);
        }
        let (strom, osoby) = self.prepis_strom(id, Some(true))?;
        Ok(Zmeneny {
            osoba,
            strom,
            osoby,
            historia: self.historia()?,
        })
    }

    pub fn uprav_osobu(&mut self, id: i64, udaje: &PersonData) -> Result<Zmeneny, Chyba> {
        self.zmen(|s| s.update_person(id, udaje).map(|()| Some(id)))
    }

    /// `len_jemu`: nového rodiča dostane iba táto osoba, nie jej súrodenci.
    pub fn pridaj_pribuzneho(
        &mut self,
        osoba: i64,
        vztah: Relative,
        zdroj: &RelativeSource,
        len_jemu: bool,
    ) -> Result<Zmeneny, Chyba> {
        self.zmen(|s| {
            s.add_relative_scoped(osoba, vztah, zdroj, len_jemu)
                .map(Some)
        })
    }

    pub fn nova_osoba(&mut self, udaje: &PersonData) -> Result<Zmeneny, Chyba> {
        self.zmen(|s| s.create_person(udaje).map(Some))
    }

    pub fn zamkni_osobu(&mut self, id: i64, zamknuta: bool) -> Result<Zmeneny, Chyba> {
        self.zmen(|s| s.set_locked(id, zamknuta).map(|()| Some(id)))
    }

    /// Vlastný, adoptívny, nevlastný rodič alebo pestún.
    pub fn vztah_dietata(
        &mut self,
        dieta: i64,
        rodina: i64,
        rodic: i64,
        vztah: &str,
    ) -> Result<Zmeneny, Chyba> {
        let vztah = match vztah {
            "birth" => ChildRelation::Birth,
            "adopted" => ChildRelation::Adopted,
            "step" => ChildRelation::Step,
            "foster" => ChildRelation::Foster,
            v => return Err(Chyba::Ina(format!("Neznámy vzťah: {v}"))),
        };
        self.zmen(|s| {
            s.set_child_relation(dieta, rodina, rodic, vztah)
                .map(|()| None)
        })
    }

    /// Zruší väzbu; všetky osoby v rodokmeni ostanú.
    pub fn odpoj(&mut self, vazba: Vazba) -> Result<Zmeneny, Chyba> {
        self.zmen(|s| {
            match vazba {
                Vazba::Rodic {
                    dieta,
                    rodina,
                    rodic,
                } => s.remove_parent_of(dieta, rodina, rodic),
                Vazba::Dieta { rodina, dieta } => s.remove_child(rodina, dieta),
                Vazba::Partner { rodina, osoba } => s.remove_partner(rodina, osoba),
            }
            .map(|()| None)
        })
    }

    pub fn nova_skupina(&mut self, nazov: &str) -> Result<Zmeneny, Chyba> {
        self.zmen(|s| s.create_group(nazov).map(|_| None))
    }

    pub fn premenuj_strom(&mut self, nazov: &str) -> Result<Zmeneny, Chyba> {
        self.zmen(|s| s.set_tree_name(nazov.trim()).map(|()| None))
    }

    pub fn pomenuj_udaj(&mut self, cislo: usize, nazov: &str) -> Result<Zmeneny, Chyba> {
        self.zmen(|s| s.set_custom_label(cislo, nazov).map(|()| None))
    }

    /// Osoba, na ktorej sa rodokmeň otvára. Rovnaký údaj používa Atavia na počítači.
    /// `None` = žiadna. Nie je to úprava rodokmeňa, preto ju krok späť nevracia.
    pub fn uvodna_osoba(&mut self, osoba: Option<i64>) -> Result<Strom, Chyba> {
        let id = self
            .otvoreny
            .as_ref()
            .ok_or_else(|| Chyba::Ina("Nie je otvorený žiadny rodokmeň.".into()))?
            .id;
        self.store()?.set_meta(
            "home_person",
            &osoba.map(|o| o.to_string()).unwrap_or_default(),
        )?;
        Ok(self.prepis_strom(id, Some(true))?.0)
    }

    pub fn zmaz_osobu(&mut self, id: i64) -> Result<Zmeneny, Chyba> {
        // jadro zámok pri mazaní nekontroluje
        if self.store()?.is_locked(id)? {
            return Err(Chyba::Ina("Osoba je zamknutá proti zmenám.".into()));
        }
        self.zmen(|s| s.delete_person(id).map(|()| None))
    }

    /// Pridá osobe fotky naraz, ako jeden krok. Fotku, ktorá v rodokmeni už je, jadro iba pripojí.
    pub fn pridaj_fotky(&mut self, osoba: i64, fotky: &[NovaFotka]) -> Result<Zmeneny, Chyba> {
        let (dir, nove) = self.docasne_fotky(fotky)?;
        let vysledok = self.zmen(|s| s.add_media(Some(osoba), &nove).map(|_| Some(osoba)));
        let _ = std::fs::remove_dir_all(&dir);
        vysledok
    }

    /// Jadro berie fotky z disku. Priečinok po zápise maže ten, kto si ho vypýtal.
    fn docasne_fotky(&self, fotky: &[NovaFotka]) -> Result<(PathBuf, Vec<NewMedia>), Chyba> {
        let dir = self.priecinok.join("fotky-tmp");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir)?;
        let zapis = || {
            let mut nove = Vec::new();
            for (i, f) in fotky.iter().enumerate() {
                let (pripona, obsah) = obsah_fotky(f)?;
                let cesta = dir.join(format!("{i}.{pripona}"));
                std::fs::write(&cesta, obsah)?;
                nove.push(NewMedia {
                    path: cesta.to_string_lossy().into_owned(),
                    kind: f.druh.clone(),
                    title: match f.nazov.trim() {
                        "" if f.druh == "document" => "Dokument".into(),
                        "" => "Fotka".into(),
                        n => n.into(),
                    },
                    year: f.rok.clone(),
                    ..Default::default()
                });
            }
            Ok(nove)
        };
        match zapis() {
            Ok(nove) => Ok((dir, nove)),
            Err(e) => {
                let _ = std::fs::remove_dir_all(&dir);
                Err(e)
            }
        }
    }

    pub fn fotka(&self, id: i64) -> Result<MediaItem, Chyba> {
        self.store()?
            .media_item(id)?
            .ok_or_else(|| Chyba::Ina("Fotka sa v rodokmeni nenašla.".into()))
    }

    pub fn uprav_fotku(&mut self, id: i64, udaje: &MediaEdit) -> Result<Zmeneny, Chyba> {
        self.zmen(|s| s.update_media(id, udaje).map(|()| None))
    }

    /// Odoberie fotku jednej osobe; `None` ju odstráni z celého rodokmeňa.
    pub fn odober_fotku(&mut self, id: i64, osoba: Option<i64>) -> Result<Zmeneny, Chyba> {
        self.zmen(|s| {
            match osoba {
                Some(o) => s.unassign_media(id, o),
                None => s.delete_media(&[id]),
            }
            .map(|()| None)
        })
    }

    /// Nový portrét: výrez (JPG v base64), fotka, ktorá už v rodokmeni je, alebo nič.
    /// Doterajší portrét sa nestratí, ostane medzi fotkami osoby.
    pub fn nastav_portret(
        &mut self,
        osoba: i64,
        vyrez: Option<String>,
        fotka: Option<i64>,
    ) -> Result<Zmeneny, Chyba> {
        let karta = self.karta(osoba)?;
        if karta.locked {
            return Err(Chyba::Ina("Osoba je zamknutá proti zmenám.".into()));
        }
        let odlozit = karta
            .person
            .portrait
            .filter(|p| Some(*p) != fotka && !karta.media.iter().any(|m| m.id == *p));
        let (popis, zmena) = match (vyrez, fotka) {
            (Some(data), _) => (
                "Nový portrét",
                PortraitChange::Image {
                    data,
                    title: PORTRET.into(),
                },
            ),
            (None, Some(id)) => ("Výber portrétu", PortraitChange::Media(id)),
            (None, None) => ("Odobratie portrétu", PortraitChange::Remove),
        };
        self.zmen_spolu(&format!("{popis}: {}", karta.person.name), |s| {
            if let Some(stary) = odlozit {
                s.assign_media(&[stary], &[osoba])?;
                if let Some(m) = s.media_item(stary)?
                    && m.title.trim().is_empty()
                {
                    s.update_media(
                        stary,
                        &MediaEdit {
                            title: PORTRET.into(),
                            year: m.year,
                            comment: m.comment,
                            kind: m.kind,
                        },
                    )?;
                }
            }
            s.set_portrait(osoba, &zmena).map(|()| Some(osoba))
        })
    }

    pub fn vyrocia(&self, dnes: Ymd, dni: u32) -> Result<Vec<Anniversary>, Chyba> {
        Ok(self
            .store()?
            .upcoming_anniversaries(dnes, dni, &AnniversaryFilter::default())?)
    }

    pub fn statistika(&self, dnes: Ymd) -> Result<TreeStatistics, Chyba> {
        Ok(self.store()?.tree_statistics(dnes)?)
    }

    /// Osoba s rodičmi, súrodencami, partnermi a deťmi.
    fn blizki(&self, id: i64) -> Result<Vec<i64>, Chyba> {
        let k = self.karta(id)?;
        let mut ludia = vec![id];
        for r in &k.parents {
            ludia.extend(
                r.father
                    .iter()
                    .chain(&r.mother)
                    .chain(&r.siblings)
                    .map(|o| o.id),
            );
        }
        for z in &k.unions {
            ludia.extend(z.partner.iter().chain(&z.children).map(|o| o.id));
        }
        Ok(ludia)
    }

    /// Životy na osi rokov: celý rodokmeň, alebo osoba s blízkymi.
    pub fn casova_os(&self, okolo: Option<i64>) -> Result<TimelineData, Chyba> {
        let ludia = okolo.map(|id| self.blizki(id)).transpose()?;
        Ok(self.store()?.timeline(ludia.as_deref())?)
    }

    /// Udalosti, ktoré si používateľ v Atavii zapísal na os do súboru rodokmeňa (JSON).
    pub fn udalosti_osi(&self) -> Result<String, Chyba> {
        Ok(self.store()?.timeline_events()?)
    }

    /// Miesta udalostí s polohou aj bez nej.
    pub fn mapa(&self, okolo: Option<i64>) -> Result<MapData, Chyba> {
        let ludia = okolo.map(|id| self.blizki(id)).transpose()?;
        Ok(self.store()?.map_data(ludia.as_deref(), None)?)
    }

    /// Miesta bez polohy: čo navrhuje zoznam obcí a čo v ňom nie je.
    pub fn navrhy_poloh(&self) -> Result<NavrhyPoloh, Chyba> {
        let store = self.store()?;
        let navrhy = store.coordinate_proposals(None)?;
        let nenajdene = store
            .places_overview()?
            .into_iter()
            .filter(|m| m.data.lat.is_none() && !navrhy.iter().any(|n| n.place == m.id))
            .map(|m| (m.id, m.data.name))
            .collect();
        Ok(NavrhyPoloh { navrhy, nenajdene })
    }

    pub fn dopln_polohy(&mut self, polohy: &[CoordinateItem]) -> Result<Zmeneny, Chyba> {
        self.zmen(|s| s.set_place_coordinates(polohy).map(|()| None))
    }

    /// Odkaz na otvorenie miesta v navigácii.
    pub fn odkaz_na_miesto(&self, miesto: &str) -> Result<String, Chyba> {
        let poloha = self.store()?.place_coordinates()?.get(miesto).copied();
        Ok(crate::mapa::odkaz_navigacie(miesto, poloha))
    }

    pub fn uprav_zvazok(
        &mut self,
        rodina: i64,
        druh: &str,
        udalosti: &[EventData],
    ) -> Result<Zmeneny, Chyba> {
        self.zmen(|s| {
            s.update_family(rodina, UnionKind::from_code(druh), udalosti)
                .map(|()| None)
        })
    }

    /// Krok späť, alebo znova.
    pub fn krok(&mut self, spat: bool) -> Result<Zmeneny, Chyba> {
        let je = self.store()?.history_list().done.len();
        let spojene =
            std::mem::take(&mut self.otvoreny.as_mut().expect("otvorený rodokmeň").spojene);
        let krokov = spojene
            .iter()
            .find(|x| je == if spat { x.koniec } else { x.koniec - x.krokov })
            .map_or(1, |x| x.krokov) as i64;
        let vysledok = self.zmen(|s| {
            s.history_go(if spat { -krokov } else { krokov })
                .map(|_| None)
        });
        self.otvoreny.as_mut().expect("otvorený rodokmeň").spojene = spojene;
        let mut z = vysledok?;
        z.historia = self.historia()?;
        Ok(z)
    }

    /// Zmena z viacerých krokov jadra. Keď niektorý zlyhá, vrátia sa všetky.
    fn zmen_spolu(
        &mut self,
        popis: &str,
        zmena: impl FnOnce(&mut Store) -> Result<Option<i64>, StoreError>,
    ) -> Result<Zmeneny, Chyba> {
        let mut krokov = 0;
        let mut z = self.zmen(|s| {
            let pred = s.history_list().done.len();
            let vysledok = zmena(s);
            krokov = s.history_list().done.len().saturating_sub(pred);
            if vysledok.is_err() {
                s.history_go(-(krokov as i64))?;
            }
            vysledok
        })?;
        if krokov > 0 {
            let praca = self.otvoreny.as_mut().expect("otvorený rodokmeň");
            praca.spojene.push(Spojene {
                koniec: praca.store.history_list().done.len(),
                krokov,
                popis: popis.into(),
            });
            z.historia = self.historia()?;
        }
        Ok(z)
    }

    /// Obsah a názov súboru `.atavia` pre počítač. Heslo rodokmeňa ostáva.
    pub fn subor(&self) -> Result<(u32, String, Vec<u8>), Chyba> {
        let store = self.store()?;
        let id = self.otvoreny.as_ref().expect("otvorený rodokmeň").id;
        let tmp = self.priecinok.join("na-ulozenie.tmp");
        let obsah = store
            .save_as(&tmp)
            .map_err(Chyba::from)
            .and_then(|()| Ok(std::fs::read(&tmp)?));
        let _ = std::fs::remove_file(&tmp);
        let nazov = nazov_suboru(&store.tree_info()?.name);
        Ok((id, format!("{nazov}.atavia"), obsah?))
    }

    /// Celý rodokmeň vo formáte GEDCOM 5.5.1, ktorý čítajú iné rodokmeňové programy.
    /// S fotkami je to ZIP: súbor `.ged` a vedľa neho priečinok s fotkami.
    pub fn gedcom(&self, fotky: bool, skry_zijucich: bool) -> Result<Gedcom, Chyba> {
        let store = self.store()?;
        let vystup = store.export_gedcom(&GedcomExportOptions {
            version: GedcomVersion::V551,
            embedded_media: fotky,
            linked_media: false,
            private_living: skry_zijucich,
            media_dir: "fotky".into(),
        })?;
        let nazov = nazov_suboru(&store.tree_info()?.name);
        let zip = fotky && !vystup.files.is_empty();
        let obsah = if zip {
            zabal(&format!("{nazov}.ged"), &vystup).map_err(std::io::Error::other)?
        } else {
            vystup.bytes()
        };
        Ok(Gedcom {
            nazov: format!("{nazov}.{}", if zip { "zip" } else { "ged" }),
            obsah,
            osob: vystup.people,
            rodin: vystup.families,
            fotiek: vystup.files.len(),
        })
    }

    /// Súbor sa podarilo uložiť mimo aplikácie.
    pub fn ulozene_mimo(&self, id: u32) -> Result<Strom, Chyba> {
        if self.otvoreny.as_ref().is_none_or(|p| p.id != id) {
            return Err(Chyba::Ina("Rodokmeň sa medzitým zatvoril.".into()));
        }
        Ok(self.prepis_strom(id, Some(false))?.0)
    }

    fn zalohy_stromu(&self, id: u32) -> Backups {
        Backups::new(&self.priecinok.join("zalohy"), &self.cesta(id))
    }

    pub fn zalohy(&self) -> Result<Vec<BackupInfo>, Chyba> {
        self.store()?;
        let id = self.otvoreny.as_ref().expect("otvorený rodokmeň").id;
        Ok(self.zalohy_stromu(id).list())
    }

    /// Vráti rodokmeň do stavu zálohy. Dnešný stav sa najprv odloží medzi zálohy.
    pub fn obnov(&mut self, zaloha: &str) -> Result<Otvoreny, Chyba> {
        let zaloha = self
            .zalohy()?
            .into_iter()
            .find(|z| z.path == zaloha)
            .ok_or_else(|| Chyba::Ina("Záloha sa nenašla.".into()))?;
        let praca = self.otvoreny.take().expect("otvorený rodokmeň");
        let (id, heslo) = (praca.id, praca.store.password().map(str::to_string));
        // súbor sa smie nahradiť až po zatvorení
        drop(praca);
        let vysledok = self.zalohy_stromu(id).restore(
            Path::new(&zaloha.path),
            &self.cesta(id),
            heslo.as_deref(),
        );
        let o = self.otvor(id, heslo.as_deref())?;
        vysledok?;
        self.prepis_strom(id, Some(true))?;
        Ok(o)
    }

    /// Starý rodokmeň otvorený popri novom. Novším je vždy ten práve otvorený.
    fn stary(&self, id: u32, heslo: Option<&str>) -> Result<(Store, Option<String>), Chyba> {
        let novy = self.store()?;
        if self.otvoreny.as_ref().is_some_and(|p| p.id == id) || !self.cesta(id).exists() {
            return Err(Chyba::Ina(
                "Rodokmeň, ktorý sa má nahradiť, sa nenašiel.".into(),
            ));
        }
        let heslo = heslo.or(novy.password()).map(str::to_string);
        let stary = Store::open_with_password(self.cesta(id), heslo.as_deref())?;
        Ok((stary, heslo))
    }

    pub fn porovnaj(&self, stary: u32, heslo: Option<&str>) -> Result<Rozdiel, Chyba> {
        let stare = self.stary(stary, heslo)?.0.person_summaries()?;
        let nove = self.store()?.person_summaries()?;
        let podla_cisla: BTreeMap<i64, &PersonSummary> = nove.iter().map(|o| (o.id, o)).collect();
        let mut rozdiel = Rozdiel {
            chybaju: Vec::new(),
            pribudli: 0,
            zmenene: 0,
        };
        let mut najdene = 0;
        for s in &stare {
            let meno = |o: &PersonSummary| (o.given.clone(), o.surname.clone());
            let zivot = |o: &PersonSummary| (o.birth.clone(), o.death.clone());
            match podla_cisla.get(&s.id) {
                // rovnaké číslo, ale iné meno aj iné dátumy: niekto celkom iný
                Some(n) if meno(n) == meno(s) || zivot(n) == zivot(s) => {
                    najdene += 1;
                    if meno(n) != meno(s) || zivot(n) != zivot(s) {
                        rozdiel.zmenene += 1;
                    }
                }
                _ => rozdiel
                    .chybaju
                    .push(match format!("{} {}", s.given, s.surname).trim() {
                        "" => "Bez mena".to_string(),
                        m => m.to_string(),
                    }),
            }
        }
        rozdiel.pribudli = nove.len() - najdene;
        Ok(rozdiel)
    }

    /// Práve otvorený (novší) rodokmeň zaujme miesto staršieho. Starší stav sa najprv
    /// odloží medzi zálohy; ak sa to nepodarí, nič sa nezmení.
    pub fn nahrad(&mut self, stary: u32, heslo: Option<&str>) -> Result<Otvoreny, Chyba> {
        // otvorenie dokončí aj prípadný prerušený zápis, súbor je potom celý
        let (store, heslo_stareho) = self.stary(stary, heslo)?;
        drop(store);
        let zalohy = self.zalohy_stromu(stary);
        zalohy
            .set_aside(
                &self.cesta(stary),
                heslo_stareho.as_deref(),
                PRED_NAHRADENIM,
            )
            .map_err(|e| Chyba::Ina(format!("Nič sa nenahradilo, lebo zlyhala záloha: {e}")))?;
        for z in zalohy
            .list()
            .iter()
            .filter(|z| z.label == PRED_NAHRADENIM)
            .skip(ZALOH_NAHRADENI)
        {
            let _ = std::fs::remove_file(&z.path);
        }
        let praca = self.otvoreny.take().expect("otvorený rodokmeň");
        let (novy, heslo) = (praca.id, praca.store.password().map(str::to_string));
        drop(praca);
        // premenovanie je jeden krok: na mieste je vždy buď celý starý, alebo celý nový súbor
        std::fs::rename(self.cesta(novy), self.cesta(stary))?;
        let mut zoznam = self.nacitaj_zoznam();
        if let Some(mut s) = zoznam.remove(&novy) {
            s.id = stary;
            zoznam.insert(stary, s);
        }
        self.uloz_zoznam(&zoznam)?;
        self.otvor(stary, heslo.as_deref())
    }

    /// Odstráni kópiu z aplikácie aj s jej zálohami. Súbory mimo aplikácie ostávajú.
    pub fn odstran(&mut self, id: u32) -> Result<(), Chyba> {
        if self.otvoreny.as_ref().is_some_and(|p| p.id == id) {
            self.otvoreny = None;
        }
        std::fs::remove_file(self.cesta(id))?;
        // nový rodokmeň môže dostať to isté číslo a nesmie vidieť cudzie zálohy
        let zalohy = self.zalohy_stromu(id);
        if zalohy.dir().exists() {
            std::fs::remove_dir_all(zalohy.dir())?;
        }
        let mut zoznam = self.nacitaj_zoznam();
        zoznam.remove(&id);
        self.uloz_zoznam(&zoznam)
    }
}

/// Prípona a obsah fotky, ktorú poslalo okno.
fn obsah_fotky(f: &NovaFotka) -> Result<(&'static str, Vec<u8>), Chyba> {
    use base64::Engine;
    let obsah = base64::engine::general_purpose::STANDARD
        .decode(&f.data)
        .map_err(|_| Chyba::Ina("Fotka sa nepreniesla celá.".into()))?;
    match obsah.as_slice() {
        [0xFF, 0xD8, 0xFF, ..] => Ok(("jpg", obsah)),
        [0x89, b'P', b'N', b'G', ..] => Ok(("png", obsah)),
        _ => Err(Chyba::Ina("Tento obrázok sa nedá uložiť.".into())),
    }
}

fn teraz() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

fn neznamy() -> Chyba {
    Chyba::Ina(
        "Tento súbor nie je rodokmeň. Vyber súbor .atavia, .ancestry, .rodz, .rodx alebo .rod."
            .into(),
    )
}

fn hlavicka(cesta: &Path) -> std::io::Result<Vec<u8>> {
    use std::io::Read;
    let mut von = Vec::new();
    std::fs::File::open(cesta)?.take(64).read_to_end(&mut von)?;
    Ok(von)
}

/// Rozpoznáva sa podľa obsahu, nie podľa prípony: Android ju často nepovie
/// a staré rodokmene bývajú premenované na `.zip`.
fn je_stary_format(h: &[u8]) -> bool {
    let bez_bom = h.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(h);
    h.starts_with(b"PK")
        || h.starts_with(b"\xFF\xFE")
        || bez_bom.trim_ascii_start().starts_with(b"<?xml")
        || bez_bom.trim_ascii_start().starts_with(b"<Ancestry")
        || bez_bom.trim_ascii_start().starts_with(b"Ancestry")
}
