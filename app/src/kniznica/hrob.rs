//! Hrob osoby a jeho poloha.
//!
//! Hrob je obyčajné miesto pochovania druhu „cintorín“ s vlastnými súradnicami. Preto ho rovnako
//! ukáže Atavia na počítači, mapa aj navigácia. Spoločný hrob je jedno miesto viacerých osôb.

use super::*;
use atavia_core::places::PlaceInfo;

const CINTORIN: &str = "cemetery";

#[derive(Debug, Serialize, PartialEq)]
pub struct Hrob {
    pub miesto: String,
    pub lat: Option<f64>,
    pub lon: Option<f64>,
    /// Kto ďalší je v tom istom hrobe.
    pub spolu: Vec<String>,
}

/// Karta osoby, akú kreslí okno.
#[derive(Debug, Serialize)]
pub struct Karta {
    #[serde(flatten)]
    pub karta: PersonCard,
    pub hrob: Option<Hrob>,
    /// Názvy prameňov, z ktorých sú zápisy na karte.
    pub pramene: Vec<(i64, String)>,
}

#[derive(Debug, Serialize)]
pub struct PolohaFotky {
    pub id: i64,
    pub nazov: String,
    pub lat: f64,
    pub lon: f64,
}

#[derive(Debug, Deserialize)]
pub struct NovyHrob {
    pub nazov: String,
    pub lat: f64,
    pub lon: f64,
}

fn miesto_pochovania(k: &PersonCard) -> Option<&str> {
    k.events
        .iter()
        .find(|e| e.kind == "burial" && !e.place.trim().is_empty())
        .map(|e| e.place.as_str())
}

impl Kniznica {
    pub fn karta_s_hrobom(&self, id: i64) -> Result<Karta, Chyba> {
        let karta = self.karta(id)?;
        let hrob = match miesto_pochovania(&karta) {
            Some(m) => self.hrob(id, m)?,
            None => None,
        };
        let pramene = self.nazvy_pramenov(&karta)?;
        Ok(Karta {
            karta,
            hrob,
            pramene,
        })
    }

    fn miesto(&self, nazov: &str) -> Result<Option<PlaceInfo>, Chyba> {
        let vsetky = self.store()?.places_overview()?;
        Ok(vsetky.into_iter().find(|m| m.data.name == nazov))
    }

    fn hrob(&self, osoba: i64, miesto: &str) -> Result<Option<Hrob>, Chyba> {
        let Some(m) = self.miesto(miesto)?.filter(|m| m.data.kind == CINTORIN) else {
            return Ok(None);
        };
        let mut spolu: Vec<String> = self
            .store()?
            .place_uses(m.id)?
            .into_iter()
            .filter(|u| u.person != osoba && u.kind == "burial" && u.place.is_empty())
            .map(|u| u.name)
            .collect();
        spolu.dedup();
        Ok(Some(Hrob {
            miesto: m.data.name,
            lat: m.data.lat,
            lon: m.data.lon,
            spolu,
        }))
    }

    /// Fotky osoby, v ktorých ostala poloha z fotoaparátu.
    pub fn fotky_s_polohou(&self, osoba: i64) -> Result<Vec<PolohaFotky>, Chyba> {
        let store = self.store()?;
        let mut von = Vec::new();
        for m in self.karta(osoba)?.media.iter().filter(|m| m.has_data) {
            let Some(obsah) = store.media_content(m.id)? else {
                continue;
            };
            if let Some((lat, lon)) = crate::exif::poloha(&obsah.data) {
                von.push(PolohaFotky {
                    id: m.id,
                    nazov: m.title.clone(),
                    lat,
                    lon,
                });
            }
        }
        Ok(von)
    }

    /// Zapíše hrob s polohou, prípadne aj s fotkou, ako jeden krok.
    /// `udaje` je celá osoba, jej pochovanie už musí mať miesto `hrob.nazov`.
    pub fn uloz_hrob(
        &mut self,
        osoba: i64,
        udaje: &PersonData,
        hrob: &NovyHrob,
        fotka: Option<NovaFotka>,
    ) -> Result<Zmeneny, Chyba> {
        let nazov = hrob.nazov.trim().to_string();
        if nazov.is_empty() {
            return Err(Chyba::Ina("Hrob treba nejako pomenovať.".into()));
        }
        let karta = self.karta(osoba)?;
        if karta.locked {
            return Err(Chyba::Ina("Osoba je zamknutá proti zmenám.".into()));
        }
        let jestvuje = self.miesto(&nazov)?;
        if let Some(m) = &jestvuje {
            let cudzie =
                self.store()?.place_uses(m.id)?.iter().any(|u| {
                    u.place.is_empty() && !matches!(u.kind.as_str(), "burial" | "cremation")
                });
            let druh = m.data.kind.as_str();
            if cudzie || !matches!(druh, "" | CINTORIN | "address" | "other") {
                return Err(Chyba::Ina(format!(
                    "„{nazov}“ je v rodokmeni celé miesto, nielen hrob, a na mape by sa posunulo všetkým. \
                     Pomenuj hrob presnejšie, napríklad „{nazov}, cintorín“."
                )));
            }
        }
        // premenovaný hrob ostane tým istým miestom, aj pre ostatných, ktorí sú v ňom
        let doterajsi = match miesto_pochovania(&karta) {
            Some(m) if m != nazov && jestvuje.is_none() => {
                self.miesto(m)?.filter(|m| m.data.kind == CINTORIN)
            }
            _ => None,
        };
        // obec, v ktorej hrob leží: podľa začiatku názvu, inak doterajšie miesto pochovania
        let zaciatok = nazov.split(',').next().unwrap_or_default().trim();
        let obec = match self.miesto(zaciatok)? {
            Some(m) => Some(m),
            None => match miesto_pochovania(&karta) {
                Some(m) => self.miesto(m)?,
                None => None,
            },
        }
        .filter(|m| m.data.kind != CINTORIN)
        .map(|m| m.id);

        let (dir, nove) = self.docasne_fotky(fotka.as_slice())?;
        let vysledok = self.zmen_spolu(&format!("Hrob: {}", karta.person.name), |s| {
            if let Some(m) = &doterajsi {
                let mut data = m.data.clone();
                data.name.clone_from(&nazov);
                s.update_place(m.id, &data)?;
            }
            s.update_person(osoba, udaje)?;
            let m = s
                .places_overview()?
                .into_iter()
                .find(|m| m.data.name == nazov)
                .ok_or_else(|| StoreError::Invalid("Hrob sa nepodarilo zapísať.".into()))?;
            let mut data = m.data.clone();
            data.kind = CINTORIN.into();
            data.lat = Some(hrob.lat);
            data.lon = Some(hrob.lon);
            data.parent = data.parent.or(obec.filter(|o| *o != m.id));
            if data != m.data {
                s.update_place(m.id, &data)?;
            }
            if !nove.is_empty() {
                s.add_media(Some(osoba), &nove)?;
            }
            Ok(Some(osoba))
        });
        let _ = std::fs::remove_dir_all(&dir);
        vysledok
    }
}
