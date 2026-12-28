//! Pramene (matriky, listiny, knihy) a zápisy z nich.
//!
//! Prameň je celá kniha alebo listina, zápis jedno miesto v nej. Jeden zápis môže dokladať viac
//! údajov aj viacerých osôb; oprava zápisu platí pri všetkých. Rovnako to má Atavia na počítači.

use super::*;
use atavia_core::sources::{
    Citation, RecordGroup, RecordTarget, SourceData, SourceInfo, SourceUse,
};

impl Kniznica {
    pub fn pramene(&self) -> Result<Vec<SourceInfo>, Chyba> {
        Ok(self.store()?.sources()?)
    }

    pub fn pouzitia_pramena(&self, id: i64) -> Result<Vec<SourceUse>, Chyba> {
        Ok(self.store()?.source_uses(id)?)
    }

    /// Názvy prameňov, z ktorých má osoba na karte zápis. Zápis zatiaľ bez knihy má názov prázdny.
    pub(super) fn nazvy_pramenov(&self, k: &PersonCard) -> Result<Vec<(i64, String)>, Chyba> {
        let citacie = k
            .citations
            .iter()
            .chain(k.events.iter().flat_map(|e| &e.citations))
            .chain(
                k.unions
                    .iter()
                    .flat_map(|z| z.events.iter().flat_map(|e| &e.citations)),
            );
        let cisla: std::collections::BTreeSet<i64> = citacie.map(|c| c.source).collect();
        if cisla.is_empty() {
            return Ok(Vec::new());
        }
        Ok(self
            .pramene()?
            .into_iter()
            .filter(|p| cisla.contains(&p.id))
            .map(|p| {
                (
                    p.id,
                    if p.unsorted {
                        String::new()
                    } else {
                        p.data.title
                    },
                )
            })
            .collect())
    }

    /// Údaje osoby, jej rodičov a osôb `ostatni`, ktoré môže zápis dokladať.
    pub fn co_doklada(
        &self,
        osoba: i64,
        ostatni: &[i64],
        zapis: Option<i64>,
    ) -> Result<Vec<RecordGroup>, Chyba> {
        Ok(self
            .store()?
            .record_targets(&[osoba], None, ostatni, zapis, None)?)
    }

    /// Zapíše nový alebo zmenený zápis ako jeden krok. `pramen` je názov knihy: ak už v rodokmeni
    /// je, použije sa, inak sa založí. Prázdny znamená zápis zatiaľ bez knihy.
    pub fn uloz_zapis(
        &mut self,
        osoba: i64,
        ostatni: &[i64],
        zapis: Citation,
        pramen: &str,
        fotky: &[NovaFotka],
    ) -> Result<Zmeneny, Chyba> {
        let karta = self.karta(osoba)?;
        let skupiny = self.co_doklada(osoba, ostatni, zapis.id)?;
        let zamknuty = |t: &RecordTarget| {
            skupiny.iter().find(|g| {
                g.locked
                    && g.items.iter().any(|i| match t.event {
                        Some(e) => i.event == Some(e),
                        None => i.event.is_none() && t.person == Some(g.person.id),
                    })
            })
        };
        if karta.locked {
            return Err(Chyba::Ina("Osoba je zamknutá proti zmenám.".into()));
        }
        if let Some(g) = zapis.link.iter().chain(&zapis.unlink).find_map(zamknuty) {
            return Err(Chyba::Ina(format!(
                "Osoba {} je zamknutá proti zmenám.",
                g.person.name
            )));
        }
        let mut obrazky = Vec::new();
        for f in fotky {
            obrazky.push(obsah_fotky(f)?);
        }
        let pramen = pramen.trim().to_string();
        self.zmen_spolu(&format!("Zápis z prameňa: {}", karta.person.name), |s| {
            let mut zapis = zapis;
            let vsetky = s.sources()?;
            let rovnaky = |p: &&SourceInfo| kluc(&p.data.title) == kluc(&pramen);
            zapis.source = if pramen.is_empty() {
                0
            } else if let Some(p) = vsetky
                .iter()
                .find(|p| p.id == zapis.source)
                .filter(rovnaky)
                .or_else(|| vsetky.iter().find(rovnaky))
            {
                p.id
            } else {
                s.create_source(&SourceData {
                    title: pramen.clone(),
                    ..Default::default()
                })?
            };
            let nazov = match (pramen.as_str(), zapis.page.trim()) {
                ("", "") => "Zápis".to_string(),
                (p, "") => p.to_string(),
                ("", s) => format!("Zápis, {s}"),
                (p, s) => format!("{p}, {s}"),
            };
            for (pripona, obsah) in &obrazky {
                zapis
                    .images
                    .push(s.add_shrunk_image(&nazov, pripona, obsah)?);
            }
            s.save_record(&zapis).map(|()| Some(osoba))
        })
    }

    /// Odstráni zápis pri všetkých údajoch, ktoré dokladá. Prameň (kniha) v rodokmeni ostane.
    pub fn zmaz_zapis(&mut self, osoba: i64, zapis: Citation) -> Result<Zmeneny, Chyba> {
        let karta = self.karta(osoba)?;
        let mut vsade: Vec<RecordTarget> = Vec::new();
        for g in self.co_doklada(osoba, &[], zapis.id)? {
            for i in g.items.iter().filter(|i| i.checked) {
                if g.locked {
                    return Err(Chyba::Ina(format!(
                        "Zápis dokladá aj údaj osoby {}, ktorá je zamknutá proti zmenám.",
                        g.person.name
                    )));
                }
                vsade.push(RecordTarget {
                    event: i.event,
                    person: i.event.is_none().then_some(g.person.id),
                });
            }
        }
        self.zmen_spolu(
            &format!("Odstránenie zápisu: {}", karta.person.name),
            |s| {
                // jadro odpája len spoločný zápis; samostatný sa ním stane pripojením k sebe samému
                s.save_record(&Citation {
                    link: vsade.clone(),
                    unlink: vsade,
                    ..zapis
                })
                .map(|()| Some(osoba))
            },
        )
    }

    pub fn uprav_pramen(&mut self, id: i64, udaje: &SourceData) -> Result<Zmeneny, Chyba> {
        self.zmen(|s| s.update_source(id, udaje).map(|()| None))
    }

    /// Odstráni prameň aj so všetkými zápismi z neho.
    pub fn zmaz_pramen(&mut self, id: i64) -> Result<Zmeneny, Chyba> {
        let mut osoby = std::collections::BTreeSet::new();
        for u in self.pouzitia_pramena(id)? {
            for o in u.people {
                if osoby.insert(o.id) && self.karta(o.id)?.locked {
                    return Err(Chyba::Ina(format!(
                        "Zápis z tohto prameňa má aj {}, osoba zamknutá proti zmenám.",
                        o.name
                    )));
                }
            }
        }
        self.zmen(|s| s.delete_source(id).map(|()| None))
    }

    /// Zápisy prameňa `zaniká` prejdú do prameňa `ostane`.
    pub fn spoj_pramene(&mut self, ostane: i64, zanikne: i64) -> Result<Zmeneny, Chyba> {
        self.zmen(|s| s.merge_sources(ostane, zanikne).map(|()| None))
    }
}

/// Rovnaký názov napísaný inými písmenami alebo medzerami nemá založiť druhú knihu.
fn kluc(nazov: &str) -> String {
    nazov
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}
