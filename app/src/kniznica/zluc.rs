//! Tá istá osoba zapísaná dvakrát: hľadanie, porovnanie a zlúčenie.

use super::*;
use atavia_core::media::merge::MergeChoices;
use atavia_core::search::duplicates::DuplicatePair;
use atavia_core::search::merge_persons::PersonMergePreview;

impl Kniznica {
    pub fn zdvojene(&self) -> Result<Vec<DuplicatePair>, Chyba> {
        Ok(self.store()?.find_duplicates()?)
    }

    pub fn porovnaj_osoby(&self, ostane: i64, zanikne: i64) -> Result<PersonMergePreview, Chyba> {
        Ok(self.store()?.person_merge_preview(ostane, zanikne)?)
    }

    /// Doplní osobu `ostane` údajmi, väzbami, fotkami a prameňmi osoby `zanikne`.
    pub fn zluc_osoby(
        &mut self,
        ostane: i64,
        zanikne: i64,
        volby: &MergeChoices,
    ) -> Result<Zmeneny, Chyba> {
        let uvodna = self.store()?.meta("home_person")? == Some(zanikne.to_string());
        let z = self.zmen(|s| {
            s.merge_persons(ostane, zanikne, volby)
                .map(|()| Some(ostane))
        })?;
        if uvodna {
            // jadro úvodnú osobu pri zlúčení neprenáša, rodokmeň by sa otváral na nikom
            self.uvodna_osoba(Some(ostane))?;
        }
        Ok(z)
    }

    /// Dvojica sa už nebude ponúkať.
    pub fn nie_su_totozne(&mut self, a: i64, b: i64) -> Result<Zmeneny, Chyba> {
        self.zmen(|s| s.mark_not_duplicate(a, b).map(|()| None))
    }
}
