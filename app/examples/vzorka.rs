//! Vytvorí skúšobný rodokmeň vymyslenej rodiny: `cargo run -p rodokmen --example vzorka`.
//! Všetky osoby, údaje aj pramene sú vymyslené, skutočné sú len obce.
use std::collections::HashMap;

use atavia_core::card::{CardNote, EventDetail};
use atavia_core::media::{NewMedia, PortraitChange};
use atavia_core::model::{ChildRelation, UnionKind};
use atavia_core::places::PlaceData;
use atavia_core::places::gazetteer::lookup;
use atavia_core::store::Store;
use atavia_core::{
    AttributeData, EventData, Name, NameKind, PersonData, Relative, RelativeSource, Sex,
};

const M: Sex = Sex::Male;
const Z: Sex = Sex::Female;

fn udalost(kind: &str, date: &str, place: &str) -> EventData {
    EventData {
        kind: kind.into(),
        date: date.into(),
        place: place.into(),
        ..Default::default()
    }
}

fn detail(mut u: EventData, kind: &str, value: &str) -> EventData {
    u.details.push(EventDetail {
        kind: kind.into(),
        value: value.into(),
        person: None,
    });
    u
}

fn popis(mut u: EventData, text: &str) -> EventData {
    u.description = text.into();
    u
}

fn meno(kind: NameKind, given: &str, surname: &str) -> Name {
    Name {
        given: given.into(),
        surname: surname.into(),
        kind,
        ..Default::default()
    }
}

/// `nar` a `umr`: dátum a miesto. Bez úmrtia osoba žije.
fn osoba(
    sex: Sex,
    given: &str,
    surname: &str,
    nar: (&str, &str),
    umr: Option<(&str, &str)>,
) -> PersonData {
    let mut events = Vec::new();
    if nar != ("", "") {
        events.push(udalost("birth", nar.0, nar.1));
    }
    if let Some((d, m)) = umr {
        events.push(udalost("death", d, m));
    }
    PersonData {
        sex: Some(sex),
        living: umr.is_none(),
        names: vec![meno(NameKind::Primary, given, surname)],
        events,
        ..Default::default()
    }
}

trait Doplnky {
    fn rodena(self, priezvisko: &str) -> Self;
    fn plus(self, u: EventData) -> Self;
    fn poznamka(self, text: &str) -> Self;
    fn udaj(self, kind: &str, value: &str) -> Self;
}
impl Doplnky for PersonData {
    fn rodena(mut self, priezvisko: &str) -> Self {
        self.names.push(meno(NameKind::Birth, "", priezvisko));
        self
    }
    fn plus(mut self, u: EventData) -> Self {
        self.events.push(u);
        self
    }
    fn poznamka(mut self, text: &str) -> Self {
        self.notes.push(CardNote {
            kind: "note".into(),
            text: text.into(),
        });
        self
    }
    fn udaj(mut self, kind: &str, value: &str) -> Self {
        self.attributes.push(AttributeData {
            kind: kind.into(),
            value: value.into(),
        });
        self
    }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    atavia_core::i18n::set_language(atavia_core::i18n::Lang::Sk);
    let koren = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .join("vzorky");
    let mut s = Store::in_memory()?;
    s.set_tree_name("Skúšobná rodina")?;
    s.set_custom_label(1, "Prezývka domu")?;

    let partner = |s: &mut Store, kto: i64, d: PersonData, druh: UnionKind, ev: Vec<EventData>| {
        let id = s.add_relative(kto, Relative::Partner, &RelativeSource::New(d))?;
        let karta = s.person_card(kto)?.unwrap();
        let rodina = karta
            .unions
            .iter()
            .find(|u| u.partner.as_ref().is_some_and(|p| p.id == id))
            .unwrap()
            .family_id;
        s.update_family(rodina, druh, &ev)?;
        Ok::<_, atavia_core::store::StoreError>((id, rodina))
    };
    let dieta = |s: &mut Store, kto: i64, rodina: i64, d: PersonData| {
        s.add_relative(
            kto,
            Relative::Child {
                family: Some(rodina),
            },
            &RelativeSource::New(d),
        )
    };

    // 1. generácia
    let jozef = s.create_person(
        &osoba(M, "Jozef", "Vzorkovský", ("12.3.1868", "Čadca"), Some(("4.11.1941", "Čadca")))
            .plus(popis(udalost("occupation", "od 1890", "Čadca"), "roľník a drevorubač"))
            .udaj("custom1", "U Vzorkov")
            .udaj("religion", "rímskokatolícke")
            .poznamka("Vymyslená osoba na skúšanie aplikácie.\n\nJozef postavil dom v Čadci. Karta je zamknutá, aby sa dalo vyskúšať odomknutie."),
    )?;
    let mut anna_data = osoba(
        Z,
        "Anna",
        "Vzorkovská",
        ("okolo 1871", "Raková"),
        Some(("2.2.1935", "Čadca")),
    )
    .rodena("Ukážková");
    anna_data.events[0].unverified = true;
    anna_data.events[0].verify_note = "Rok je len z rozprávania, treba matriku v Rakovej.".into();
    anna_data.events[1] = detail(anna_data.events[1].clone(), "cause", "zápal pľúc");
    let (anna, r1) = partner(
        &mut s,
        jozef,
        anna_data,
        UnionKind::Married,
        vec![detail(
            udalost("marriage", "15.11.1892", "Čadca"),
            "witness",
            "Matej Príkladný",
        )],
    )?;

    // 2. generácia
    dieta(&mut s, jozef, r1, osoba(M, "Martin", "Vzorkovský", ("2.2.1894", "Čadca"), Some(("18.8.1916", "Halič")))
        .poznamka("Padol v prvej svetovej vojne. Halič je tu územie na východe, nie obec pri Lučenci, preto schválne nemá polohu."))?;
    let jan = dieta(
        &mut s,
        jozef,
        r1,
        osoba(
            M,
            "Ján",
            "Vzorkovský",
            ("24.6.1897", "Čadca"),
            Some(("9.1.1977", "Žilina")),
        )
        .plus(popis(
            udalost("residence", "1922 - 1931", "Pittsburgh"),
            "robotník v oceliarni",
        ))
        .plus(popis(
            udalost("occupation", "od 1933", "Žilina"),
            "železničiar",
        ))
        .poznamka("Odišiel za prácou do Ameriky a po smrti prvej manželky sa vrátil."),
    )?;
    let maria2 = dieta(
        &mut s,
        jozef,
        r1,
        osoba(
            Z,
            "Mária",
            "Skúšobná",
            ("8.9.1902", "Čadca"),
            Some(("1988", "Martin")),
        )
        .rodena("Vzorkovská"),
    )?;

    // 3. generácia
    let (prikladova, r2) = partner(
        &mut s,
        jan,
        osoba(
            Z,
            "Mária",
            "Vzorkovská",
            ("1901", "Turzovka"),
            Some(("6.10.1929", "Pittsburgh")),
        )
        .rodena("Príkladová"),
        UnionKind::Married,
        vec![udalost("marriage", "20.5.1921", "Turzovka")],
    )?;
    let (_, r3) = partner(
        &mut s,
        jan,
        osoba(
            Z,
            "Helena",
            "Vzorkovská",
            ("17.4.1908", "Bytča"),
            Some(("1990", "Žilina")),
        )
        .rodena("Modelová"),
        UnionKind::Married,
        vec![udalost("marriage", "11.2.1933", "Bytča")],
    )?;
    let (_, r4) = partner(
        &mut s,
        maria2,
        osoba(
            M,
            "Štefan",
            "Skúšobný",
            ("1899", "Martin"),
            Some(("1961", "Martin")),
        ),
        UnionKind::Married,
        vec![udalost("marriage", "1926", "Martin")],
    )?;
    let ondrej = dieta(
        &mut s,
        jan,
        r2,
        osoba(
            M,
            "Ondrej",
            "Vzorkovský",
            ("30.11.1924", "Pittsburgh"),
            Some(("19.3.2001", "Bratislava")),
        )
        .plus(popis(
            udalost("education", "1949", "Bratislava"),
            "stavebný inžinier",
        )),
    )?;
    dieta(
        &mut s,
        jan,
        r3,
        osoba(
            Z,
            "Irena",
            "Vzorkovská",
            ("5.5.1936", "Žilina"),
            Some(("2015", "Žilina")),
        ),
    )?;
    let peter = dieta(
        &mut s,
        jan,
        r3,
        osoba(M, "Peter", "Vzorkovský", ("3.1.1947", "Žilina"), None).plus(popis(
            udalost("occupation", "1970 - 2009", "Žilina"),
            "učiteľ dejepisu",
        )),
    )?;
    dieta(
        &mut s,
        maria2,
        r4,
        osoba(
            M,
            "Pavol",
            "Skúšobný",
            ("1930", "Martin"),
            Some(("2010", "Martin")),
        ),
    )?;

    // 4. generácia
    let (eva, r5) = partner(
        &mut s,
        ondrej,
        osoba(Z, "Eva", "Vzorkovská", ("5.1.1927", "Trnava"), None).rodena("Nákresová"),
        UnionKind::Married,
        vec![udalost("marriage", "1.7.1950", "Bratislava")],
    )?;
    let (_, r6) = partner(
        &mut s,
        peter,
        osoba(Z, "Zuzana", "Vzorová", ("1949", "Rajec"), None),
        UnionKind::Divorced,
        vec![
            udalost("marriage", "18.7.1970", "Rajec"),
            udalost("divorce", "1985", "Žilina"),
        ],
    )?;
    partner(
        &mut s,
        peter,
        osoba(Z, "Katarína", "Šablónová", ("21.10.1955", ""), None),
        UnionKind::Partners,
        vec![],
    )?;
    let jana = dieta(
        &mut s,
        ondrej,
        r5,
        osoba(Z, "Jana", "Fiktívna", ("9.4.1953", "Bratislava"), None).rodena("Vzorkovská"),
    )?;
    let tomas = dieta(
        &mut s,
        peter,
        r6,
        osoba(M, "Tomáš", "Vzorkovský", ("14.7.1973", "Žilina"), None)
            .plus(popis(
                udalost("residence", "od 2002", "Žilina"),
                "rodinný dom",
            ))
            .plus(popis(udalost("occupation", "", "Žilina"), "správca siete"))
            .udaj("email", "tomas@example.com")
            .poznamka("Úvodná osoba tohto rodokmeňa."),
    )?;
    let lucia = dieta(
        &mut s,
        peter,
        r6,
        osoba(Z, "Lucia", "Vzorkovská", ("23.9.1976", "Martin"), None),
    )?;
    for rodic in s
        .person_card(lucia)?
        .unwrap()
        .parents
        .iter()
        .flat_map(|r| [&r.father, &r.mother])
        .flatten()
        .map(|o| o.id)
        .collect::<Vec<_>>()
    {
        s.set_child_relation(lucia, r6, rodic, ChildRelation::Adopted)?;
    }

    // 5. a 6. generácia
    let (_, r7) = partner(
        &mut s,
        jana,
        osoba(
            M,
            "Milan",
            "Fiktívny",
            ("1950", "Senec"),
            Some(("29.12.2006", "Senec")),
        ),
        UnionKind::Married,
        vec![udalost("marriage", "10.6.1978", "Bratislava")],
    )?;
    let (_, r8) = partner(
        &mut s,
        tomas,
        osoba(Z, "Monika", "Vzorkovská", ("2.12.1975", "Prievidza"), None).rodena("Náhradná"),
        UnionKind::Married,
        vec![udalost("marriage", "28.12.2001", "Žilina")],
    )?;
    let michal = dieta(
        &mut s,
        jana,
        r7,
        osoba(M, "Michal", "Fiktívny", ("27.8.1980", "Bratislava"), None),
    )?;
    dieta(
        &mut s,
        jana,
        r7,
        osoba(Z, "Andrea", "Fiktívna", ("1983", "Bratislava"), None),
    )?;
    dieta(
        &mut s,
        tomas,
        r8,
        osoba(M, "Adam", "Vzorkovský", ("16.2.2004", "Žilina"), None),
    )?;
    dieta(
        &mut s,
        tomas,
        r8,
        osoba(Z, "Ema", "Vzorkovská", ("8.11.2008", "Žilina"), None),
    )?;
    let (_, r9) = partner(
        &mut s,
        michal,
        osoba(Z, "Simona", "Cvičná", ("", ""), None),
        UnionKind::Partners,
        vec![],
    )?;
    dieta(
        &mut s,
        michal,
        r9,
        osoba(M, "Oliver", "Fiktívny", ("31.12.2016", "Bratislava"), None),
    )?;

    // polohy: obce zo zoznamu jadra (GeoNames), okres rozhoduje medzi rovnakými názvami
    let okresy = HashMap::from([
        ("Raková", "Čadca"),
        ("Martin", "Martin"),
        ("Rajec", "Žilina"),
    ]);
    for m in s.places_overview()? {
        let nazov = m.data.name.clone();
        let poloha = if nazov == "Pittsburgh" {
            Some((40.4406, -79.9959, "city".to_string()))
        } else {
            lookup(&nazov, 20)
                .into_iter()
                .find(|h| {
                    h.name == nazov
                        && h.country == "SK"
                        && okresy
                            .get(nazov.as_str())
                            .is_none_or(|o| h.district.contains(o))
                })
                .map(|h| (h.lat, h.lon, h.kind))
        };
        match poloha {
            Some((lat, lon, kind)) if nazov != "Halič" => {
                println!("  {nazov}: {lat:.4}, {lon:.4} ({kind})");
                s.update_place(
                    m.id,
                    &PlaceData {
                        lat: Some(lat),
                        lon: Some(lon),
                        ..m.data
                    },
                )?;
            }
            _ => println!("  {nazov}: bez polohy"),
        }
    }

    let obrazok = |n: &str| {
        koren
            .join("obrazky")
            .join(format!("{n}.jpg"))
            .to_string_lossy()
            .into_owned()
    };
    for (id, n) in [
        (jozef, "jozef"),
        (anna, "anna"),
        (jan, "jan"),
        (eva, "eva"),
        (tomas, "tomas"),
    ] {
        s.set_portrait(
            id,
            &PortraitChange::File {
                path: obrazok(n),
                link: false,
                shrink: false,
            },
        )?;
    }
    let foto = |n: &str, title: &str, year: &str| NewMedia {
        path: obrazok(n),
        kind: "photo".into(),
        title: title.into(),
        year: year.into(),
        ..Default::default()
    };
    s.add_media(Some(jozef), &[foto("dom", "Dom v Čadci", "1895")])?;
    s.add_media(Some(jan), &[foto("lod", "Loď do Ameriky", "1922")])?;

    let g = s.create_group("Vysťahovalci")?;
    for id in [jan, prikladova, ondrej] {
        s.set_group_member(g, id, true)?;
    }
    s.set_locked(jozef, true)?;
    s.set_meta("home_person", &tomas.to_string())?;

    let ciel = koren.join("Skusobna_rodina.atavia");
    let _ = std::fs::remove_file(&ciel);
    s.save_as(&ciel)?;
    println!("{}: {} osôb", ciel.display(), s.person_count()?);
    Ok(())
}
