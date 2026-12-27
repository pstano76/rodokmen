//! Knižnica rodokmeňov uložených v aplikácii. Nezávisí od okna ani od Androidu,
//! preto sa dá celá skúšať bežnými testami.
//!
//! Vybraný súbor sa nikdy nemení: aplikácia si z neho urobí vlastnú kópiu `.atavia`.

use std::collections::BTreeMap;
use std::path::PathBuf;

use atavia_core::legacy::LegacyError;
use atavia_core::{ImportError, PersonCard, PersonSummary, Store, StoreError};
use serde::{Deserialize, Serialize};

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
}

/// Údaje otvoreného rodokmeňa pre zoznam osôb.
#[derive(Debug, Serialize)]
pub struct Otvoreny {
    pub strom: Strom,
    pub osoby: Vec<PersonSummary>,
    /// Osoba, ktorú mal rodokmeň vybranú v pôvodnom programe.
    pub vybrana: Option<i64>,
    pub upozornenia: Vec<String>,
}

pub struct Kniznica {
    priecinok: PathBuf,
    otvoreny: Option<(u32, Store)>,
}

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
        self.otvoreny = Some((id, store));
        self.obsah(id)
    }

    fn obsah(&self, id: u32) -> Result<Otvoreny, Chyba> {
        let store = self.store()?;
        let osoby = store.person_summaries()?;
        let nazov = store.tree_info()?.name.trim().to_string();
        let strom = Strom {
            id,
            nazov: if nazov.is_empty() {
                format!("Rodokmeň {id}")
            } else {
                nazov
            },
            osob: osoby.len() as i64,
            heslo: store.has_password(),
        };
        let mut zoznam = self.nacitaj_zoznam();
        zoznam.insert(id, strom.clone());
        self.uloz_zoznam(&zoznam)?;
        let cislo = |kluc| -> Result<Option<i64>, StoreError> {
            Ok(store.meta(kluc)?.and_then(|v| v.parse().ok()))
        };
        let vybrana = cislo("home_person")?
            .or(cislo("active_person")?)
            .filter(|v| osoby.iter().any(|o| o.id == *v));
        Ok(Otvoreny {
            strom,
            osoby,
            vybrana,
            upozornenia: Vec::new(),
        })
    }

    fn store(&self) -> Result<&Store, Chyba> {
        self.otvoreny
            .as_ref()
            .map(|(_, s)| s)
            .ok_or_else(|| Chyba::Ina("Nie je otvorený žiadny rodokmeň.".into()))
    }

    pub fn karta(&self, id: i64) -> Result<PersonCard, Chyba> {
        self.store()?
            .person_card(id)?
            .ok_or_else(|| Chyba::Ina("Osoba sa v rodokmeni nenašla.".into()))
    }

    /// Obrázok otvoreného rodokmeňa: typ súboru a obsah.
    pub fn obrazok(&self, strom: u32, id: i64) -> Option<(String, Vec<u8>)> {
        let (otvoreny, store) = self.otvoreny.as_ref()?;
        if *otvoreny != strom {
            return None;
        }
        let m = store.media_content(id).ok()??;
        Some((m.file_type, m.data))
    }

    /// Odstráni kópiu z aplikácie. Pôvodný súbor, z ktorého vznikla, ostáva.
    pub fn odstran(&mut self, id: u32) -> Result<(), Chyba> {
        if self.otvoreny.as_ref().is_some_and(|(o, _)| *o == id) {
            self.otvoreny = None;
        }
        std::fs::remove_file(self.cesta(id))?;
        let mut zoznam = self.nacitaj_zoznam();
        zoznam.remove(&id);
        self.uloz_zoznam(&zoznam)
    }
}

fn neznamy() -> Chyba {
    Chyba::Ina(
        "Tento súbor nie je rodokmeň. Vyber súbor .atavia, .ancestry, .rodz, .rodx alebo .rod."
            .into(),
    )
}

fn hlavicka(cesta: &std::path::Path) -> std::io::Result<Vec<u8>> {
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
