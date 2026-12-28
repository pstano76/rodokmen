//! Skúšky knižnice na vymyslenej rodine. Skutočné rodokmene do repozitára nepatria.

use std::io::Write;
use std::path::PathBuf;

use atavia_core::calendar::Ymd;
use atavia_core::places::gazetteer::CoordinateItem;
use atavia_core::{EventData, Name, NameKind, PersonData, Relative, RelativeSource, Sex};
use rodokmen_lib::kniznica::{Chyba, Kniznica, Vazba};

const XML: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<Ancestry><Version><MajorVersion>1</MajorVersion><MinorVersion>0</MinorVersion><Release>21</Release><Build>86</Build></Version>
<General><Name>Skúšobní</Name><ActivePerson>3</ActivePerson></General><Photos/><Documents/><Files/><Groups/>
<People>
<Person><Number>1</Number><ID>1</ID><FirstName>Ján</FirstName><LastName>Skúšobný</LastName><Gender>M</Gender><Birth><Date>1890</Date></Birth><Head>true</Head></Person>
<Person><Number>2</Number><ID>2</ID><FirstName>Mária</FirstName><LastName>Skúšobná</LastName><Gender>F</Gender><Head>false</Head></Person>
<Person><Number>3</Number><ID>3</ID><FirstName>Peter</FirstName><LastName>Skúšobný</LastName><Gender>M</Gender><Birth><Date>1920</Date></Birth><Head>false</Head><Father>1</Father><Mother>2</Mother></Person>
</People><Partnerships/><Trees/></Ancestry>"#;

fn rodz(heslo: Option<&str>) -> Vec<u8> {
    let mut zip = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    let mut o = zip::write::SimpleFileOptions::default();
    if let Some(h) = heslo {
        o = o.with_aes_encryption(zip::AesMode::Aes256, h);
    }
    zip.start_file("project.rodx", o).unwrap();
    zip.write_all(XML.as_bytes()).unwrap();
    zip.start_file("heads\\head1.jpg", o).unwrap();
    zip.write_all(b"PORTRET").unwrap();
    zip.finish().unwrap().into_inner()
}

fn priecinok(meno: &str) -> PathBuf {
    let p = std::env::temp_dir().join(format!("rodokmen-{}-{meno}", std::process::id()));
    let _ = std::fs::remove_dir_all(&p);
    p
}

#[test]
fn prevedie_ukaze_a_znova_otvori() {
    let p = priecinok("prevod");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    k.odloz(&rodz(None)).unwrap();
    let o = k.preved(None).unwrap();
    assert_eq!(
        (o.strom.nazov.as_str(), o.strom.osob, o.strom.heslo),
        ("Skúšobní", 3, false)
    );
    let peter = o.osoby.iter().find(|x| x.given == "Peter").unwrap().id;
    assert_eq!(o.vybrana, Some(peter));
    let karta = k.karta(peter).unwrap();
    let otec = karta.parents[0].father.as_ref().unwrap();
    assert_eq!(otec.name, "Ján Skúšobný");
    assert_eq!(
        k.obrazok(o.strom.id, otec.portrait.unwrap()).unwrap().1,
        b"PORTRET"
    );
    assert!(k.obrazok(o.strom.id + 1, otec.portrait.unwrap()).is_none());

    // po novom spustení aplikácie
    let mut k = Kniznica::nova(p.clone()).unwrap();
    assert_eq!(k.stromy(), vec![o.strom.clone()]);
    assert_eq!(k.otvor(o.strom.id, None).unwrap().osoby, o.osoby);
    // stratený zoznam rodokmeň neskryje
    std::fs::remove_file(p.join("zoznam.json")).unwrap();
    assert_eq!(k.stromy().len(), 1);
    // výstup sa dá znova vložiť ako .atavia
    k.odloz(&std::fs::read(p.join("1.atavia")).unwrap())
        .unwrap();
    assert_eq!(k.preved(None).unwrap().strom.id, 2);
    k.odstran(1).unwrap();
    assert_eq!(k.stromy().iter().map(|s| s.id).collect::<Vec<_>>(), [2]);
    std::fs::remove_dir_all(p).unwrap();
}

#[test]
fn heslo_sa_pyta_a_ostane() {
    let p = priecinok("heslo");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    k.odloz(&rodz(Some("tajné"))).unwrap();
    assert_eq!(k.preved(None).unwrap_err(), Chyba::HesloTreba);
    assert_eq!(k.preved(Some("zlé")).unwrap_err(), Chyba::HesloZle);
    let id = k.preved(Some("tajné")).unwrap().strom.id;
    assert_eq!(k.stromy().len(), 1);
    assert_eq!(k.otvor(id, None).unwrap_err(), Chyba::HesloTreba);
    assert_eq!(k.otvor(id, Some("zlé")).unwrap_err(), Chyba::HesloZle);
    assert_eq!(k.otvor(id, Some("tajné")).unwrap().osoby.len(), 3);
    // zaheslovaný .atavia ako vstup
    k.odloz(&std::fs::read(p.join("1.atavia")).unwrap())
        .unwrap();
    assert_eq!(k.preved(None).unwrap_err(), Chyba::HesloTreba);
    assert_eq!(k.preved(Some("zlé")).unwrap_err(), Chyba::HesloZle);
    assert!(k.preved(Some("tajné")).unwrap().strom.heslo);
    std::fs::remove_dir_all(p).unwrap();
}

#[test]
fn cudzi_a_poskodeny_subor_nic_nenechaju() {
    let p = priecinok("cudzi");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    let mut useknuty = rodz(None);
    useknuty.truncate(useknuty.len() / 2);
    let mut databaza = b"SQLite format 3\0".to_vec();
    databaza.resize(4096, 7);
    for zly in [
        b"\xFF\xD8\xFF\xE0 obrazok".to_vec(),
        Vec::new(),
        b"ahoj".to_vec(),
        useknuty,
        databaza,
    ] {
        k.odloz(&zly).unwrap();
        assert!(matches!(k.preved(None), Err(Chyba::Ina(_))));
        assert!(k.stromy().is_empty());
        assert!(!p.join("caka-na-prevod").exists());
    }
    assert!(matches!(k.otvor(9, None), Err(Chyba::Ina(_))));
    assert!(!p.join("9.atavia").exists());
    std::fs::remove_dir_all(p).unwrap();
}

fn nova(meno: &str, sex: Sex) -> RelativeSource {
    RelativeSource::New(PersonData {
        sex: Some(sex),
        living: true,
        names: vec![Name {
            given: meno.into(),
            surname: "Skúšobný".into(),
            kind: NameKind::Primary,
            ..Default::default()
        }],
        events: vec![EventData {
            kind: "birth".into(),
            date: "1.2.1950".into(),
            place: "Žilina".into(),
            ..Default::default()
        }],
        ..Default::default()
    })
}

#[test]
fn zapise_vrati_ulozi_a_obnovi() {
    let p = priecinok("zapis");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    k.odloz(&rodz(None)).unwrap();
    let o = k.preved(None).unwrap();
    assert!(!o.strom.neulozene && o.strom.pridany > 0);
    let peter = o.osoby.iter().find(|x| x.given == "Peter").unwrap().id;
    assert!(k.zalohy().unwrap().is_empty());

    let z = k
        .pridaj_pribuzneho(peter, Relative::Partner, &nova("Eva", Sex::Female), false)
        .unwrap();
    assert_eq!(
        (z.osoby.len(), z.strom.osob, z.strom.neulozene),
        (4, 4, true)
    );
    assert!(z.historia.undo.is_some());
    assert_eq!(k.zalohy().unwrap().len(), 1);
    let rodina = k.karta(peter).unwrap().unions[0].family_id;
    k.pridaj_pribuzneho(
        peter,
        Relative::Child {
            family: Some(rodina),
        },
        &nova("Milan", Sex::Male),
        false,
    )
    .unwrap();
    k.uprav_zvazok(
        rodina,
        "married",
        &[EventData {
            kind: "marriage".into(),
            date: "1945".into(),
            ..Default::default()
        }],
    )
    .unwrap();
    assert_eq!(k.zalohy().unwrap().len(), 1, "jedna záloha na otvorenie");
    // Znova zapíšeme tri kroky po vrátení
    for _ in 0..3 {
        k.krok(true).unwrap();
    }
    assert_eq!(k.stromy()[0].osob, 3);
    for _ in 0..3 {
        k.krok(false).unwrap();
    }
    let karta = k.karta(peter).unwrap();
    assert_eq!(
        (
            karta.unions[0].children.len(),
            karta.unions[0].events[0].date.as_str()
        ),
        (1, "1945")
    );

    // súbor pre počítač obsahuje zmeny a dá sa vložiť späť
    let (id, nazov, obsah) = k.subor().unwrap();
    assert_eq!(nazov, "Skúšobní.atavia");
    assert!(!k.ulozene_mimo(id).unwrap().neulozene);
    k.odloz(&obsah).unwrap();
    assert_eq!(k.preved(None).unwrap().osoby.len(), 5);

    // záloha spred prvej zmeny
    k.otvor(id, None).unwrap();
    let zaloha = k.zalohy().unwrap()[0].path.clone();
    let o = k.obnov(&zaloha).unwrap();
    assert_eq!((o.osoby.len(), k.stromy()[0].neulozene), (3, true));
    assert!(k.zalohy().unwrap().iter().any(|z| z.before_restore));
    assert_eq!(
        k.karta(peter).unwrap().parents[0]
            .father
            .as_ref()
            .unwrap()
            .name,
        "Ján Skúšobný"
    );
    let otec = k.karta(peter).unwrap().parents[0]
        .father
        .as_ref()
        .unwrap()
        .portrait
        .unwrap();
    assert_eq!(
        k.obrazok(id, otec).unwrap().1,
        b"PORTRET",
        "záloha vráti aj obrázky"
    );

    // odstránenie zmaže aj zálohy, nový rodokmeň s tým istým číslom ich nesmie vidieť
    k.odstran(id).unwrap();
    k.odstran(2).unwrap();
    k.odloz(&rodz(None)).unwrap();
    assert_eq!(k.preved(None).unwrap().strom.id, id);
    assert!(k.zalohy().unwrap().is_empty());
    std::fs::remove_dir_all(p).unwrap();
}

#[test]
fn zapis_a_zaloha_s_heslom() {
    let p = priecinok("zapis-heslo");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    k.odloz(&rodz(Some("tajné"))).unwrap();
    let o = k.preved(Some("tajné")).unwrap();
    k.pridaj_pribuzneho(
        o.osoby[0].id,
        Relative::Partner,
        &nova("X", Sex::Unknown),
        false,
    )
    .unwrap();
    let zaloha = k.zalohy().unwrap()[0].path.clone();
    assert!(atavia_core::safety::is_encrypted(zaloha.as_ref()));
    let (_, _, obsah) = k.subor().unwrap();
    assert!(!obsah.starts_with(b"SQLite"));
    assert_eq!(k.obnov(&zaloha).unwrap().osoby.len(), 3);
    std::fs::remove_dir_all(p).unwrap();
}

#[test]
fn zmaze_osobu_a_vrati_ju() {
    let p = priecinok("mazanie");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    k.odloz(&rodz(None)).unwrap();
    let o = k.preved(None).unwrap();
    let id = |m: &str| o.osoby.iter().find(|x| x.given == m).unwrap().id;
    let (jan, peter) = (id("Ján"), id("Peter"));
    let pred = k.karta(jan).unwrap();
    assert_eq!(k.zmaz_osobu(jan).unwrap().osoby.len(), 2);
    let rodicia = &k.karta(peter).unwrap().parents[0];
    assert!(rodicia.father.is_none() && rodicia.mother.is_some());
    assert_eq!(k.krok(true).unwrap().osoby.len(), 3);
    assert_eq!(k.karta(jan).unwrap(), pred, "Späť vráti osobu so všetkým");
    std::fs::remove_dir_all(p).unwrap();
}

#[test]
fn nahradi_novsim_suborom() {
    let p = priecinok("nahradenie");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    k.odloz(&rodz(None)).unwrap();
    let o = k.preved(None).unwrap();
    let id = |m: &str| o.osoby.iter().find(|x| x.given == m).unwrap().id;
    // „počítač“: Mária zmazaná, Eva pridaná, Jánovi zmenené narodenie
    k.zmaz_osobu(id("Mária")).unwrap();
    k.pridaj_pribuzneho(
        id("Peter"),
        Relative::Partner,
        &nova("Eva", Sex::Female),
        false,
    )
    .unwrap();
    let z_pocitaca = k.subor().unwrap().2;
    k.krok(true).unwrap();
    k.krok(true).unwrap();
    // zmena, ktorá je len v mobile
    k.pridaj_pribuzneho(
        id("Ján"),
        Relative::Child { family: None },
        &nova("Mobilný", Sex::Male),
        false,
    )
    .unwrap();

    k.odloz(&z_pocitaca).unwrap();
    let novy = k.preved(None).unwrap().strom.id;
    assert_eq!(novy, 2);
    let r = k.porovnaj(1, None).unwrap();
    assert_eq!(r.chybaju.len(), 2, "{r:?}");
    assert!(r.chybaju.contains(&"Mobilný Skúšobný".to_string()));
    assert_eq!((r.pribudli, r.zmenene), (1, 0));
    assert!(k.porovnaj(novy, None).is_err(), "sám so sebou nie");

    let o = k.nahrad(1, None).unwrap();
    assert_eq!(
        (o.strom.id, o.osoby.len(), o.strom.neulozene),
        (1, 3, false)
    );
    assert_eq!(k.stromy().len(), 1);
    // starší stav je v zálohe aj s obrázkom
    let z = k
        .zalohy()
        .unwrap()
        .into_iter()
        .find(|z| z.label == "pred nahradením")
        .unwrap();
    let o = k.obnov(&z.path).unwrap();
    assert!(o.osoby.iter().any(|x| x.given == "Mobilný") && o.osoby.len() == 4);
    std::fs::remove_dir_all(p).unwrap();
}

#[test]
fn nahradenie_s_heslom() {
    let p = priecinok("nahradenie-heslo");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    k.odloz(&rodz(Some("staré"))).unwrap();
    k.preved(Some("staré")).unwrap();
    k.odloz(&rodz(None)).unwrap();
    k.preved(None).unwrap();
    assert_eq!(k.porovnaj(1, None).unwrap_err(), Chyba::HesloTreba);
    assert_eq!(k.nahrad(1, Some("zlé")).unwrap_err(), Chyba::HesloZle);
    assert_eq!(k.stromy().len(), 2, "pri zlom hesle sa nič nestane");
    assert!(k.porovnaj(1, Some("staré")).unwrap().chybaju.is_empty());
    assert!(!k.nahrad(1, Some("staré")).unwrap().strom.heslo);
    assert_eq!(k.stromy().len(), 1);
    std::fs::remove_dir_all(p).unwrap();
}

#[test]
fn fotky_a_portret() {
    use base64::Engine;
    use rodokmen_lib::kniznica::NovaFotka;
    let p = priecinok("fotky");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    k.odloz(&rodz(None)).unwrap();
    let o = k.preved(None).unwrap();
    let id = |m: &str| o.osoby.iter().find(|x| x.given == m).unwrap().id;
    let (jan, peter) = (id("Ján"), id("Peter"));
    let b64 = |b: &[u8]| base64::engine::general_purpose::STANDARD.encode(b);
    let jpg = b"\xFF\xD8\xFF\xE0fotka".to_vec();
    let nova = |data: &[u8], druh: &str, nazov: &str| NovaFotka {
        data: b64(data),
        druh: druh.into(),
        nazov: nazov.into(),
        rok: "1915".into(),
    };

    k.pridaj_fotky(
        peter,
        &[
            nova(&jpg, "photo", "Svadba"),
            nova(b"\x89PNGmatrika", "document", ""),
        ],
    )
    .unwrap();
    let media = k.karta(peter).unwrap().media;
    let prehlad: Vec<_> = media
        .iter()
        .map(|m| {
            (
                m.kind.as_str(),
                m.title.as_str(),
                m.file_type.as_str(),
                m.year.as_str(),
            )
        })
        .collect();
    assert_eq!(
        prehlad,
        [
            ("photo", "Svadba", "jpg", "1915"),
            ("document", "Dokument", "png", "1915")
        ]
    );
    assert_eq!(k.obrazok(1, media[0].id).unwrap().1, jpg);
    assert!(!p.join("fotky-tmp").exists());
    // jedno pridanie = jeden krok späť
    k.krok(true).unwrap();
    assert!(k.karta(peter).unwrap().media.is_empty());
    k.krok(false).unwrap();
    // cudzí obsah sa odmietne celý
    assert!(
        k.pridaj_fotky(peter, &[nova(&jpg, "photo", ""), nova(b"nic", "photo", "")])
            .is_err()
    );
    assert_eq!(k.karta(peter).unwrap().media.len(), 2);

    // tá istá fotka u druhej osoby sa neuloží dvakrát, len pripojí
    k.pridaj_fotky(jan, &[nova(&jpg, "photo", "Svadba")])
        .unwrap();
    let f = k.karta(jan).unwrap().media[0].id;
    assert_eq!((f, k.fotka(f).unwrap().persons), (media[0].id, 2));
    k.odober_fotku(f, Some(jan)).unwrap();
    assert_eq!(
        (
            k.karta(jan).unwrap().media.len(),
            k.fotka(f).unwrap().persons
        ),
        (0, 1)
    );

    // portrét je samostatný výrez: zmazanie fotky ho nezruší
    k.nastav_portret(peter, Some(b64(b"\xFF\xD8\xFFvyrez")), None)
        .unwrap();
    k.odober_fotku(f, None).unwrap();
    let karta = k.karta(peter).unwrap();
    assert_eq!(karta.media.len(), 1);
    assert_eq!(
        k.obrazok(1, karta.person.portrait.unwrap()).unwrap().1,
        b"\xFF\xD8\xFFvyrez"
    );
    k.nastav_portret(peter, None, None).unwrap();
    assert!(k.karta(peter).unwrap().person.portrait.is_none());
    // všetko späť až po začiatok
    while k.historia().unwrap().undo.is_some() {
        k.krok(true).unwrap();
    }
    assert!(k.karta(peter).unwrap().media.is_empty());
    std::fs::remove_dir_all(p).unwrap();
}

#[test]
fn strom_predkov() {
    let p = priecinok("strom");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    k.odloz(&rodz(None)).unwrap();
    let o = k.preved(None).unwrap();
    let id = |m: &str| o.osoby.iter().find(|x| x.given == m).unwrap().id;
    let (jan, peter) = (id("Ján"), id("Peter"));
    k.pridaj_pribuzneho(jan, Relative::Parent, &nova("Dedo", Sex::Male), false)
        .unwrap();
    let s = k.predkovia(peter, 1).unwrap();
    let otec = s.otec.as_ref().unwrap();
    assert_eq!(otec.osoba.name, "Ján Skúšobný");
    assert!(
        otec.dalsi && otec.otec.is_none(),
        "vyššie sú ďalší, ale nekreslia sa"
    );
    assert!(!s.dalsi && !s.matka.as_ref().unwrap().dalsi);
    let s = k.predkovia(peter, 2).unwrap();
    let otec = s.otec.unwrap();
    assert!(!otec.dalsi);
    assert_eq!(otec.otec.unwrap().osoba.given, "Dedo");
    assert!(k.predkovia(999, 2).is_err());
    std::fs::remove_dir_all(p).unwrap();
}

#[test]
fn strom_potomkov() {
    let p = priecinok("potomkovia");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    k.odloz(&rodz(None)).unwrap();
    let o = k.preved(None).unwrap();
    let id = |m: &str| o.osoby.iter().find(|x| x.given == m).unwrap().id;
    let (jan, peter) = (id("Ján"), id("Peter"));
    k.pridaj_pribuzneho(peter, Relative::Partner, &nova("Eva", Sex::Female), false)
        .unwrap();
    let rodina = k.karta(peter).unwrap().unions[0].family_id;
    k.pridaj_pribuzneho(
        peter,
        Relative::Child {
            family: Some(rodina),
        },
        &nova("Milan", Sex::Male),
        false,
    )
    .unwrap();
    // dieťa bez známeho druhého rodiča
    k.pridaj_pribuzneho(
        jan,
        Relative::Child { family: None },
        &nova("Mimo", Sex::Male),
        false,
    )
    .unwrap();

    let s = k.potomkovia(jan, 1).unwrap();
    let deti = |z: &rodokmen_lib::kniznica::Zvazok| {
        z.deti
            .iter()
            .map(|d| d.osoba.given.clone())
            .collect::<Vec<_>>()
    };
    let s_mariou = s.zvazky.iter().find(|z| z.partner.is_some()).unwrap();
    assert_eq!(
        (
            s_mariou.partner.as_ref().unwrap().given.as_str(),
            deti(s_mariou)
        ),
        ("Mária", vec!["Peter".to_string()])
    );
    assert_eq!(
        deti(s.zvazky.iter().find(|z| z.partner.is_none()).unwrap()),
        ["Mimo"]
    );
    let p1 = &s_mariou.deti[0];
    assert!(
        p1.dalsi && p1.zvazky.is_empty(),
        "nižšie sú ďalší, ale nekreslia sa"
    );
    let s = k.potomkovia(jan, 2).unwrap();
    let p2 = &s.zvazky.iter().find(|z| z.partner.is_some()).unwrap().deti[0];
    assert!(!p2.dalsi);
    assert_eq!(
        (
            p2.zvazky[0].partner.as_ref().unwrap().given.as_str(),
            deti(&p2.zvazky[0])
        ),
        ("Eva", vec!["Milan".to_string()])
    );
    std::fs::remove_dir_all(p).unwrap();
}

#[test]
fn vazby_skupiny_a_uvodna_osoba() {
    let p = priecinok("vazby");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    k.odloz(&rodz(None)).unwrap();
    let o = k.preved(None).unwrap();
    let kto = |m: &str| o.osoby.iter().find(|x| x.given == m).unwrap().id;
    let (jan, maria, peter) = (kto("Ján"), kto("Mária"), kto("Peter"));
    assert_eq!((o.uvodna, o.vybrana), (None, Some(peter)));

    k.pridaj_pribuzneho(peter, Relative::Sibling, &nova("Anna", Sex::Female), false)
        .unwrap();
    let rodina = k.karta(peter).unwrap().parents[0].family_id;
    assert_eq!(k.karta(peter).unwrap().parents[0].siblings.len(), 1);
    k.vztah_dietata(peter, rodina, jan, "adopted").unwrap();
    assert!(
        k.karta(peter)
            .unwrap()
            .parents
            .iter()
            .any(|r| r.father_relation == "adopted")
    );
    assert!(k.vztah_dietata(peter, rodina, jan, "iné").is_err());
    k.krok(true).unwrap();

    // odpojenie matky sa sestry nedotkne a matka v rodokmeni ostane
    k.odpoj(Vazba::Rodic {
        dieta: peter,
        rodina,
        rodic: maria,
    })
    .unwrap();
    assert!(
        k.karta(peter)
            .unwrap()
            .parents
            .iter()
            .all(|r| r.mother.is_none())
    );
    assert_eq!(k.karta(maria).unwrap().unions[0].children.len(), 1);
    k.krok(true).unwrap();
    k.odpoj(Vazba::Partner {
        rodina,
        osoba: maria,
    })
    .unwrap();
    assert!(k.karta(maria).unwrap().unions.is_empty());
    k.krok(true).unwrap();

    // zamknutú osobu nejde odpojiť ani zmazať
    k.zamkni_osobu(peter, true).unwrap();
    assert!(
        k.odpoj(Vazba::Dieta {
            rodina,
            dieta: peter
        })
        .is_err()
    );
    assert!(k.zmaz_osobu(peter).is_err());
    k.zamkni_osobu(peter, false).unwrap();

    k.nova_skupina("Prvá").unwrap();
    assert!(k.nova_skupina("Prvá").is_err());
    let podklad = k.podklad().unwrap();
    assert_eq!((podklad.osoby.len(), podklad.skupiny.len()), (4, 1));
    let podla = |id| podklad.osoby.iter().find(|x| x.id == id).unwrap().rodicov;
    assert_eq!((podla(peter), podla(jan)), (2, 0));

    assert_eq!(
        k.premenuj_strom("Nový názov").unwrap().strom.nazov,
        "Nový názov"
    );
    k.pomenuj_udaj(1, "Dom").unwrap();
    assert_eq!(k.vlastne_udaje().unwrap()[0], "Dom");

    let id = k.uvodna_osoba(Some(jan)).unwrap().id;
    k.uloz_nastavenia(&serde_json::json!({ "start": "posledny" }))
        .unwrap();
    let mut k = Kniznica::nova(p.clone()).unwrap();
    assert_eq!(k.nastavenia()["start"], "posledny");
    let o = k.otvor(id, None).unwrap();
    assert_eq!((o.uvodna, o.vybrana), (Some(jan), Some(jan)));
    k.uvodna_osoba(None).unwrap();
    assert_eq!(k.otvor(id, None).unwrap().uvodna, None);
    std::fs::remove_dir_all(p).unwrap();
}

#[test]
fn zamkne_vsetky_a_vrati_naraz() {
    let p = priecinok("zamok");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    k.odloz(&rodz(None)).unwrap();
    let o = k.preved(None).unwrap();
    let id = o.osoby[0].id;
    k.zamkni_osobu(id, true).unwrap();
    assert!(k.zamkni_vsetky(false).is_ok());
    assert!(k.zamkni_vsetky(false).is_err(), "nie je čo odomknúť");
    k.krok(true).unwrap();
    assert_eq!(
        k.zamknutych().unwrap(),
        1,
        "pôvodný stav, nie všetko naopak"
    );

    let z = k.zamkni_vsetky(true).unwrap();
    assert_eq!(z.historia.undo.as_deref(), Some("Zamknutie všetkých osôb"));
    assert_eq!(k.zamknutych().unwrap(), 3);
    assert!(k.skupiny().unwrap().is_empty(), "dočasná skupina zanikla");
    assert!(k.zmaz_osobu(id).is_err());
    let z = k.krok(true).unwrap();
    assert_eq!(k.zamknutych().unwrap(), 1);
    assert_eq!(z.historia.redo.as_deref(), Some("Zamknutie všetkých osôb"));
    assert!(z.historia.undo.is_some() && !z.historia.undo.unwrap().contains("všetkých"));
    k.krok(false).unwrap();
    assert_eq!(k.zamknutych().unwrap(), 3);
    assert!(k.skupiny().unwrap().is_empty());
    std::fs::remove_dir_all(p).unwrap();
}

/// Odobratý ani vymenený portrét sa nestratí, ostane medzi fotkami. Celé je to jeden krok.
#[test]
fn odobraty_portret_ostane_medzi_fotkami() {
    let p = priecinok("portret");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    k.odloz(&rodz(None)).unwrap();
    let o = k.preved(None).unwrap();
    let jan = o.osoby.iter().find(|x| x.given == "Ján").unwrap().id;
    let stary = k.karta(jan).unwrap().person.portrait.unwrap();
    let fotky = |k: &Kniznica| -> Vec<(i64, String)> {
        let k = k.karta(jan).unwrap();
        k.media.iter().map(|m| (m.id, m.title.clone())).collect()
    };
    let z = k.nastav_portret(jan, None, None).unwrap();
    assert_eq!(
        z.historia.undo.as_deref(),
        Some("Odobratie portrétu: Ján Skúšobný")
    );
    assert_eq!(k.karta(jan).unwrap().person.portrait, None);
    assert_eq!(fotky(&k), [(stary, "Portrét".to_string())]);
    assert_eq!(k.obrazok(o.strom.id, stary).unwrap().1, b"PORTRET");
    let z = k.krok(true).unwrap();
    assert!(z.historia.undo.is_none(), "jeden krok späť stačí");
    assert_eq!(k.karta(jan).unwrap().person.portrait, Some(stary));
    assert!(fotky(&k).is_empty());
    k.krok(false).unwrap();
    assert_eq!(fotky(&k).len(), 1);

    // nový výrez, potom návrat k starému: oba ostanú
    let vyrez = base64::Engine::encode(
        &base64::engine::general_purpose::STANDARD,
        b"\xFF\xD8\xFFvyrez",
    );
    k.nastav_portret(jan, Some(vyrez), None).unwrap();
    let novy = k.karta(jan).unwrap().person.portrait.unwrap();
    k.nastav_portret(jan, None, Some(stary)).unwrap();
    assert_eq!(k.karta(jan).unwrap().person.portrait, Some(stary));
    assert!(fotky(&k).iter().any(|f| f.0 == novy) && fotky(&k).len() == 2);
    k.zamkni_osobu(jan, true).unwrap();
    assert!(k.nastav_portret(jan, None, None).is_err());
    std::fs::remove_dir_all(p).unwrap();
}

#[test]
fn prehlady() {
    let p = priecinok("prehlady");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    k.odloz(&rodz(None)).unwrap();
    let o = k.preved(None).unwrap();
    let kto = |m: &str| o.osoby.iter().find(|x| x.given == m).unwrap().id;
    let udaje = PersonData {
        sex: Some(Sex::Female),
        living: true,
        names: vec![Name {
            given: "Eva".into(),
            kind: NameKind::Primary,
            ..Default::default()
        }],
        events: vec![EventData {
            kind: "birth".into(),
            date: "3.1.1950".into(),
            ..Default::default()
        }],
        ..Default::default()
    };
    k.nova_osoba(&udaje).unwrap();
    // cez koniec roka: 27. 12. 2026 → 3. 1. 2027 je 7 dní a 77 rokov
    let dnes = Ymd {
        year: 2026,
        month: 12,
        day: 27,
    };
    let v = k.vyrocia(dnes, 7).unwrap();
    assert_eq!(v.len(), 1);
    assert_eq!(
        (v[0].years, v[0].days_until, v[0].persons[0].name.as_str()),
        (77, Some(7), "Eva")
    );
    assert!(k.vyrocia(dnes, 6).unwrap().is_empty());
    let s = k.statistika(dnes).unwrap();
    assert_eq!((s.people, s.men, s.women, s.generations), (4, 2, 2, 2));
    assert_eq!(
        k.casova_os(Some(kto("Peter"))).unwrap().persons.len()
            + k.casova_os(Some(kto("Peter"))).unwrap().skipped,
        3
    );
    std::fs::remove_dir_all(p).unwrap();
}

/// GEDCOM ide načítať späť, počty sedia a údaje žijúcich sa na želanie nedostanú von.
#[test]
fn gedcom_a_skryti_zijuci() {
    let p = priecinok("gedcom");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    k.odloz(&rodz(None)).unwrap();
    let o = k.preved(None).unwrap();
    let peter = o.osoby.iter().find(|x| x.given == "Peter").unwrap().id;
    let udaje = PersonData {
        sex: Some(Sex::Female),
        living: true,
        names: vec![Name {
            given: "Žofia".into(),
            surname: "Žijúca".into(),
            kind: NameKind::Primary,
            ..Default::default()
        }],
        events: vec![EventData {
            kind: "birth".into(),
            date: "3.1.1950".into(),
            place: "Tajná Lehota".into(),
            ..Default::default()
        }],
        notes: vec![atavia_core::card::CardNote {
            kind: "note".into(),
            text: "Súkromná poznámka".into(),
        }],
        ..Default::default()
    };
    k.pridaj_pribuzneho(
        peter,
        Relative::Child { family: None },
        &RelativeSource::New(udaje),
        false,
    )
    .unwrap();

    let g = k.gedcom(false, false).unwrap();
    let text = String::from_utf8(g.obsah).unwrap();
    assert!(
        g.nazov.ends_with(".ged") && g.osob == 4,
        "{} {}",
        g.nazov,
        g.osob
    );
    assert!(text.starts_with("0 HEAD") && text.contains("5.5.1") && text.contains("1950"));
    assert!(text.contains("Tajná Lehota") && text.contains("Súkromná poznámka"));

    let g = k.gedcom(false, true).unwrap();
    let text = String::from_utf8(g.obsah).unwrap();
    assert_eq!(text.matches(" INDI").count(), 4);
    assert!(text.contains("Žofia") && text.contains("2 SURN Žijúca"));
    for tajne in ["1950", "Tajná Lehota", "Súkromná poznámka"] {
        assert!(!text.contains(tajne), "uniklo: {tajne}");
    }

    let g = k.gedcom(true, true).unwrap();
    assert!(g.nazov.ends_with(".zip") && g.fotiek > 0);
    let z = zip::ZipArchive::new(std::io::Cursor::new(g.obsah)).unwrap();
    assert_eq!(z.len(), g.fotiek + 1);
    assert!(
        z.file_names().any(|n| n.unwrap().ends_with(".ged"))
            && z.file_names().any(|n| n.unwrap().starts_with("fotky/"))
    );
    std::fs::remove_dir_all(p).unwrap();
}

/// Kontrolné čísla skúšobného rodokmeňa z `vzorky/README.md`.
#[test]
fn skusobna_rodina() {
    let p = priecinok("vzorka");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    let subor = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../vzorky/Skusobna_rodina.atavia"
    );
    k.odloz(&std::fs::read(subor).unwrap()).unwrap();
    let o = k.preved(None).unwrap();
    let kto = |m: &str, p: &str| {
        o.osoby
            .iter()
            .find(|x| x.given == m && x.surname == p)
            .unwrap()
            .id
    };
    assert_eq!(o.uvodna, Some(kto("Tomáš", "Vzorkovský")));
    let dnes = Ymd {
        year: 2026,
        month: 12,
        day: 27,
    };
    let s = k.statistika(dnes).unwrap();
    assert_eq!((s.people, s.men, s.women, s.living), (26, 12, 14, 14));
    assert_eq!(
        (s.generations, s.families, s.marriages, s.places),
        (6, 10, 8, 13)
    );
    let v = k.vyrocia(dnes, 30).unwrap();
    assert_eq!((v.len(), v.iter().filter(|x| x.round).count()), (6, 6));
    let podklad = k.podklad().unwrap();
    assert_eq!(podklad.osoby.iter().filter(|x| x.rodicov == 0).count(), 11);
    assert_eq!(podklad.osoby.iter().filter(|x| x.neoverene).count(), 1);
    assert_eq!((podklad.skupiny.len(), podklad.skupiny[0].osob), (1, 3));
    assert_eq!(k.zamknutych().unwrap(), 1);
    assert!(k.karta(kto("Jozef", "Vzorkovský")).unwrap().locked);
    // mapa: všetky miesta okrem Haliče majú polohu
    let m = k.mapa(None).unwrap();
    assert_eq!(
        (m.places.len(), &m.missing[..]),
        (12, &[("Halič".to_string(), 1)][..])
    );
    let cadca = m.places.iter().find(|x| x.name == "Čadca").unwrap();
    assert!((cadca.lat - 49.435).abs() < 0.01 && (cadca.lon - 18.789).abs() < 0.01);
    assert!(
        k.mapa(Some(kto("Tomáš", "Vzorkovský")))
            .unwrap()
            .places
            .len()
            < 12
    );
    assert_eq!(k.odkaz_na_miesto("Halič").unwrap(), "geo:0,0?q=Hali%C4%8D");
    assert!(k.odkaz_na_miesto("Čadca").unwrap().starts_with("geo:49.43"));
    let n = k.navrhy_poloh().unwrap();
    let halic = &n.navrhy[0];
    assert_eq!(
        (n.navrhy.len(), n.nenajdene.len(), halic.place_name.as_str()),
        (1, 0, "Halič")
    );
    let z = k
        .dopln_polohy(&[CoordinateItem {
            place: halic.place,
            lat: 49.8,
            lon: 24.0,
            kind: String::new(),
            municipality: None,
        }])
        .unwrap();
    assert!(z.historia.undo.is_some());
    assert!(k.mapa(None).unwrap().missing.is_empty());
    k.krok(true).unwrap();
    assert_eq!(k.mapa(None).unwrap().missing.len(), 1);
    let deti: Vec<_> = k
        .karta(kto("Ján", "Vzorkovský"))
        .unwrap()
        .unions
        .iter()
        .map(|z| z.children.len())
        .collect();
    assert_eq!(deti, [1, 2]);
    std::fs::remove_dir_all(p).unwrap();
}

#[test]
fn hrob_s_polohou() {
    use base64::Engine;
    use rodokmen_lib::kniznica::NovaFotka;
    use rodokmen_lib::kniznica::hrob::NovyHrob;
    let p = priecinok("hrob");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    k.odloz(&rodz(None)).unwrap();
    let o = k.preved(None).unwrap();
    let kto = |m: &str| o.osoby.iter().find(|x| x.given == m).unwrap().id;
    let (jan, maria, peter) = (kto("Ján"), kto("Mária"), kto("Peter"));
    // zomrel v Žiline, ktorá má svoju polohu; `hrob` je miesto pochovania
    let udaje = |meno: &str, hrob: &str| PersonData {
        sex: Some(Sex::Male),
        names: vec![Name {
            given: meno.into(),
            surname: "Skúšobný".into(),
            kind: NameKind::Primary,
            ..Default::default()
        }],
        events: ["death", "burial"]
            .iter()
            .map(|kind| EventData {
                kind: (*kind).into(),
                date: "1960".into(),
                place: if *kind == "death" { "Žilina" } else { hrob }.into(),
                ..Default::default()
            })
            .collect(),
        ..Default::default()
    };
    k.uprav_osobu(jan, &udaje("Ján", "Žilina")).unwrap();
    let zilina = k.navrhy_poloh().unwrap().navrhy[0].place;
    let poloha = |place, lat, lon| CoordinateItem {
        place,
        lat,
        lon,
        kind: "town".into(),
        municipality: None,
    };
    k.dopln_polohy(&[poloha(zilina, 49.22, 18.74)]).unwrap();
    assert_eq!(k.karta_s_hrobom(jan).unwrap().hrob, None);

    let novy = |nazov: &str| NovyHrob {
        nazov: nazov.into(),
        lat: 49.435,
        lon: 18.7889,
    };
    // celé mesto sa hrobom stať nesmie, ani chybná fotka nesmie nechať polovicu zápisu
    let krokov = k.historia().unwrap().undo;
    let chyba = k.uloz_hrob(jan, &udaje("Ján", "Žilina"), &novy("Žilina"), None);
    assert!(matches!(chyba, Err(Chyba::Ina(t)) if t.contains("Žilina, cintorín")));
    let zla = NovaFotka {
        data: "bm9wZQ==".into(),
        druh: "photo".into(),
        nazov: "Hrob".into(),
        rok: String::new(),
    };
    let hrob = "Žilina, cintorín, hrob Skúšobných";
    assert!(
        k.uloz_hrob(jan, &udaje("Ján", hrob), &novy(hrob), Some(zla))
            .is_err()
    );
    assert_eq!(k.historia().unwrap().undo, krokov);

    // hrob aj s fotkou je jeden krok a fotka si polohu nesie ďalej
    let snimka = std::fs::read(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../vzorky/Hrob_s_polohou.jpg"
    ))
    .unwrap();
    let (lat, lon) = rodokmen_lib::exif::poloha(&snimka).unwrap();
    assert!((lat - 49.435).abs() < 1e-5 && (lon - 18.7889).abs() < 1e-5);
    let fotka = NovaFotka {
        data: base64::engine::general_purpose::STANDARD.encode(&snimka),
        druh: "photo".into(),
        nazov: "Hrob".into(),
        rok: String::new(),
    };
    let z = k
        .uloz_hrob(jan, &udaje("Ján", hrob), &novy(hrob), Some(fotka))
        .unwrap();
    assert_eq!(z.historia.undo.as_deref(), Some("Hrob: Ján Skúšobný"));
    let h = k.karta_s_hrobom(jan).unwrap().hrob.unwrap();
    assert_eq!(
        (h.miesto.as_str(), h.lat, h.lon, h.spolu.len()),
        (hrob, Some(49.435), Some(18.7889), 0)
    );
    let f = k.fotky_s_polohou(jan).unwrap();
    assert!(f.len() == 1 && (f[0].lat - 49.435).abs() < 1e-5);
    assert_eq!(
        k.odkaz_na_miesto(hrob).unwrap(),
        "geo:49.435000,18.788900?q=49.435000,18.788900"
    );
    // Žilina ostala tam, kde bola, a hrob je pod ňou
    let m = k.mapa(None).unwrap();
    let kde = |n: &str| {
        m.places
            .iter()
            .find(|x| x.name == n)
            .map(|x| (x.lat, x.lon))
    };
    assert_eq!(kde("Žilina"), Some((49.22, 18.74)));
    assert_eq!(kde(hrob), Some((49.435, 18.7889)));

    // spoločný hrob; po premenovaní ostane spoločný
    k.uloz_hrob(maria, &udaje("Mária", hrob), &novy(hrob), None)
        .unwrap();
    assert_eq!(
        k.karta_s_hrobom(jan).unwrap().hrob.unwrap().spolu,
        ["Mária Skúšobný"]
    );
    let iny = "Žilina, starý cintorín, hrob 12";
    k.uloz_hrob(maria, &udaje("Mária", iny), &novy(iny), None)
        .unwrap();
    let h = k.karta_s_hrobom(jan).unwrap().hrob.unwrap();
    assert_eq!((h.miesto.as_str(), h.spolu.len()), (iny, 1));

    // späť: premenovanie, Máriin hrob, Jánov hrob aj s fotkou
    for _ in 0..3 {
        k.krok(true).unwrap();
    }
    let karta = k.karta_s_hrobom(jan).unwrap();
    assert!(karta.hrob.is_none() && karta.karta.media.is_empty());
    k.krok(false).unwrap();
    assert!(k.karta_s_hrobom(jan).unwrap().hrob.is_some());
    k.zamkni_osobu(peter, true).unwrap();
    assert!(
        k.uloz_hrob(peter, &udaje("Peter", hrob), &novy(hrob), None)
            .is_err()
    );
    std::fs::remove_dir_all(p).unwrap();
}

#[test]
fn pramene_a_zapisy() {
    use atavia_core::sources::{Citation, RecordTarget, SourceData};
    use base64::Engine;
    use rodokmen_lib::kniznica::NovaFotka;
    let p = priecinok("pramene");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    k.odloz(&rodz(None)).unwrap();
    let o = k.preved(None).unwrap();
    let kto = |m: &str| o.osoby.iter().find(|x| x.given == m).unwrap().id;
    let (jan, maria, peter) = (kto("Ján"), kto("Mária"), kto("Peter"));
    let ciel = |k: &Kniznica, osoba: i64, druh: Option<&str>| {
        let g = k.co_doklada(osoba, &[], None).unwrap();
        let g = g.iter().find(|g| g.person.id == osoba).unwrap().clone();
        let i = g
            .items
            .iter()
            .find(|i| i.kind.as_deref() == druh)
            .unwrap_or_else(|| panic!("{druh:?} medzi {:?}", g.items));
        RecordTarget {
            event: i.event,
            person: i.event.is_none().then_some(osoba),
        }
    };
    let skupiny = k.co_doklada(peter, &[], None).unwrap();
    assert_eq!(
        skupiny
            .iter()
            .map(|g| (g.person.id, g.relation.as_str()))
            .collect::<Vec<_>>(),
        [(peter, "self"), (jan, "father"), (maria, "mother")]
    );
    assert_eq!(k.karta_s_hrobom(peter).unwrap().pramene, []);

    // nový zápis založí knihu, dokladá syna aj matku a nesie snímku; všetko je jeden krok
    let snimka = NovaFotka {
        data: base64::engine::general_purpose::STANDARD.encode(b"\xFF\xD8\xFF\xE0matrika"),
        druh: "document".into(),
        nazov: String::new(),
        rok: String::new(),
    };
    let zapis = Citation {
        page: "str. 12, č. 34".into(),
        note: "Kmotor Juraj".into(),
        link: vec![
            ciel(&k, peter, Some("birth")),
            ciel(&k, peter, None),
            ciel(&k, maria, None),
        ],
        ..Default::default()
    };
    let z = k
        .uloz_zapis(
            peter,
            &[],
            zapis.clone(),
            "Matrika N 1910–1930, Žilina",
            &[snimka],
        )
        .unwrap();
    assert_eq!(
        z.historia.undo.as_deref(),
        Some("Zápis z prameňa: Peter Skúšobný")
    );
    k.krok(true).unwrap();
    assert!(k.pramene().unwrap().is_empty(), "späť zmizne aj kniha");
    k.krok(false).unwrap();
    let karta = k.karta_s_hrobom(peter).unwrap();
    let kniha = karta.pramene[0].0;
    assert_eq!(
        karta.pramene,
        [(kniha, "Matrika N 1910–1930, Žilina".to_string())]
    );
    let narodenie = karta
        .karta
        .events
        .iter()
        .find(|e| e.kind == "birth")
        .unwrap();
    let c = narodenie.citations[0].clone();
    assert_eq!(
        (c.page.as_str(), c.images.len(), c.shared),
        ("str. 12, č. 34", 1, 2)
    );
    assert_eq!(karta.karta.citations[0].share, c.share);
    assert_eq!(k.karta(maria).unwrap().citations[0].note, "Kmotor Juraj");
    let f = k.fotka(c.images[0]).unwrap();
    assert_eq!(
        (f.title.as_str(), f.persons),
        ("Matrika N 1910–1930, Žilina, str. 12, č. 34", 0)
    );

    // oprava platí všade, rovnaký názov inými písmenami nezaloží druhú knihu
    let zmena = Citation {
        page: "str. 13".into(),
        unlink: vec![ciel(&k, peter, None)],
        link: Vec::new(),
        ..c.clone()
    };
    k.uloz_zapis(peter, &[], zmena, "  matrika n 1910–1930,  Žilina ", &[])
        .unwrap();
    let ps = k.pramene().unwrap();
    assert_eq!((ps.len(), ps[0].citations, ps[0].records), (1, 2, 1));
    assert_eq!(k.karta(maria).unwrap().citations[0].page, "str. 13");
    assert!(k.karta(peter).unwrap().citations.is_empty());
    let u = k.pouzitia_pramena(kniha).unwrap();
    assert_eq!(u.len(), 2);

    // zamknutá matka: ani oprava jej údaja, ani odstránenie zápisu, ktorý ju dokladá
    k.zamkni_osobu(maria, true).unwrap();
    let krokov = k.historia().unwrap().undo;
    let c = k.karta(peter).unwrap().events[0].citations[0].clone();
    assert!(matches!(k.zmaz_zapis(peter, c.clone()), Err(Chyba::Ina(t)) if t.contains("Mária")));
    let odpoj = Citation {
        unlink: vec![ciel(&k, maria, None)],
        ..c.clone()
    };
    assert!(
        k.uloz_zapis(peter, &[], odpoj, "Matrika N 1910–1930, Žilina", &[])
            .is_err()
    );
    assert_eq!(k.historia().unwrap().undo, krokov);
    assert!(matches!(k.zmaz_pramen(kniha), Err(Chyba::Ina(t)) if t.contains("Mária")));
    k.zamkni_osobu(maria, false).unwrap();

    // zlúčenie dvoch kníh, úprava knihy, odstránenie zápisu a knihy
    let samostatny = Citation {
        page: "fol. 2".into(),
        link: vec![ciel(&k, jan, Some("birth"))],
        ..Default::default()
    };
    k.uloz_zapis(jan, &[], samostatny, "Matrika Žilina", &[])
        .unwrap();
    let druha = k
        .pramene()
        .unwrap()
        .iter()
        .find(|p| p.id != kniha)
        .unwrap()
        .id;
    k.spoj_pramene(kniha, druha).unwrap();
    assert_eq!(k.pramene().unwrap().len(), 1);
    let mut udaje: SourceData = k.pramene().unwrap()[0].data.clone();
    udaje.repository = "Štátny archív v Žiline".into();
    k.uprav_pramen(kniha, &udaje).unwrap();
    assert_eq!(
        k.pramene().unwrap()[0].data.repository,
        "Štátny archív v Žiline"
    );
    // zápis pri jedinom údaji (samostatný) aj spoločný sa odstráni celý, kniha ostane
    let c = k.karta(jan).unwrap().events[0].citations[0].clone();
    k.zmaz_zapis(jan, c).unwrap();
    assert!(k.karta(jan).unwrap().events[0].citations.is_empty());
    let c = k.karta(peter).unwrap().events[0].citations[0].clone();
    let z = k.zmaz_zapis(peter, c).unwrap();
    assert_eq!(
        z.historia.undo.as_deref(),
        Some("Odstránenie zápisu: Peter Skúšobný")
    );
    assert!(k.karta(maria).unwrap().citations.is_empty());
    let ps = k.pramene().unwrap();
    assert_eq!((ps.len(), ps[0].citations), (1, 0));
    k.zmaz_pramen(kniha).unwrap();
    assert!(k.pramene().unwrap().is_empty());

    // zápis bez knihy
    let bez = Citation {
        note: "Rozprávala stará mama".into(),
        link: vec![ciel(&k, peter, None)],
        ..Default::default()
    };
    k.uloz_zapis(peter, &[], bez, " ", &[]).unwrap();
    let ps = k.pramene().unwrap();
    assert!(ps.len() == 1 && ps[0].unsorted);
    assert_eq!(
        k.karta_s_hrobom(peter).unwrap().pramene,
        [(ps[0].id, String::new())]
    );
    std::fs::remove_dir_all(p).unwrap();
}

#[test]
fn zluci_zdvojene_osoby() {
    use atavia_core::media::merge::MergeChoice;
    let p = priecinok("zluc");
    let mut k = Kniznica::nova(p.clone()).unwrap();
    k.odloz(&rodz(None)).unwrap();
    let o = k.preved(None).unwrap();
    let kto = |m: &str| o.osoby.iter().find(|x| x.given == m).unwrap().id;
    let (jan, peter) = (kto("Ján"), kto("Peter"));
    assert!(k.zdvojene().unwrap().is_empty());
    let druhy = |datum: &str, miesto: &str| PersonData {
        sex: Some(Sex::Male),
        names: vec![Name {
            given: "Ján".into(),
            surname: "Skúšobný".into(),
            kind: NameKind::Primary,
            ..Default::default()
        }],
        events: vec![EventData {
            kind: "birth".into(),
            date: datum.into(),
            place: miesto.into(),
            ..Default::default()
        }],
        ..Default::default()
    };
    let dvojnik = k
        .nova_osoba(&druhy("4.5.1890", "Čadca"))
        .unwrap()
        .osoba
        .unwrap();
    let d = k.zdvojene().unwrap();
    assert_eq!((d.len(), d[0].a.id, d[0].b.id), (1, jan, dvojnik));
    assert!(d[0].score > 50 && !d[0].reasons.is_empty());

    // „Nie sú totožné“ sa pamätá a dá sa vrátiť
    k.nie_su_totozne(jan, dvojnik).unwrap();
    assert!(k.zdvojene().unwrap().is_empty());
    k.krok(true).unwrap();
    assert_eq!(k.zdvojene().unwrap().len(), 1);

    let n = k.porovnaj_osoby(jan, dvojnik).unwrap();
    let datum = n
        .conflicts
        .iter()
        .find(|c| c.this_value == "1890" && c.other_value == "4.5.1890")
        .unwrap();
    assert!(datum.finer, "presnejší dátum sa má ponúknuť");
    let volby = [(datum.key.clone(), MergeChoice::Take(true))].into();

    // zamknutá osoba sa nezlúči
    k.zamkni_osobu(dvojnik, true).unwrap();
    assert!(k.zluc_osoby(jan, dvojnik, &volby).is_err());
    k.zamkni_osobu(dvojnik, false).unwrap();

    k.uvodna_osoba(Some(dvojnik)).unwrap();
    let z = k.zluc_osoby(jan, dvojnik, &volby).unwrap();
    assert_eq!((z.osoba, z.osoby.len()), (Some(jan), 3));
    let karta = k.karta(jan).unwrap();
    let narodenie = &karta.events[0];
    assert_eq!(
        (narodenie.date.as_str(), narodenie.place.as_str()),
        ("4.5.1890", "Čadca")
    );
    assert_eq!(
        k.karta(peter).unwrap().parents[0]
            .father
            .as_ref()
            .unwrap()
            .id,
        jan
    );
    // rodokmeň sa otvorí na tom, kto ostal
    let strom = k.stromy()[0].id;
    assert_eq!(k.otvor(strom, None).unwrap().vybrana, Some(jan));
    std::fs::remove_dir_all(p).unwrap();
}

#[test]
fn odkaz_pramena_len_na_web() {
    use rodokmen_lib::webova_adresa as w;
    assert_eq!(
        w(" https://dkc.kbs.sk/a#b ").as_deref(),
        Some("https://dkc.kbs.sk/a#b")
    );
    assert_eq!(
        w("www.familysearch.org/ark:/61903").as_deref(),
        Some("https://www.familysearch.org/ark:/61903")
    );
    assert_eq!(
        w("HTTP://slovakiana.sk").as_deref(),
        Some("HTTP://slovakiana.sk")
    );
    for zle in [
        "",
        "str. 12",
        "str.12",
        "javascript:alert(1)",
        "file:///data/x",
        "intent://x",
        "kniha",
    ] {
        assert_eq!(w(zle), None, "{zle}");
    }
}
