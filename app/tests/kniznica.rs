//! Skúšky knižnice na vymyslenej rodine. Skutočné rodokmene do repozitára nepatria.

use std::io::Write;
use std::path::PathBuf;

use rodokmen_lib::kniznica::{Chyba, Kniznica};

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
    assert_eq!((o.strom.nazov.as_str(), o.strom.osob, o.strom.heslo), ("Skúšobní", 3, false));
    let peter = o.osoby.iter().find(|x| x.given == "Peter").unwrap().id;
    assert_eq!(o.vybrana, Some(peter));
    let karta = k.karta(peter).unwrap();
    let otec = karta.parents[0].father.as_ref().unwrap();
    assert_eq!(otec.name, "Ján Skúšobný");
    assert_eq!(k.obrazok(o.strom.id, otec.portrait.unwrap()).unwrap().1, b"PORTRET");
    assert!(k.obrazok(o.strom.id + 1, otec.portrait.unwrap()).is_none());

    // po novom spustení aplikácie
    let mut k = Kniznica::nova(p.clone()).unwrap();
    assert_eq!(k.stromy(), vec![o.strom.clone()]);
    assert_eq!(k.otvor(o.strom.id, None).unwrap().osoby, o.osoby);
    // stratený zoznam rodokmeň neskryje
    std::fs::remove_file(p.join("zoznam.json")).unwrap();
    assert_eq!(k.stromy().len(), 1);
    // výstup sa dá znova vložiť ako .atavia
    k.odloz(&std::fs::read(p.join("1.atavia")).unwrap()).unwrap();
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
    k.odloz(&std::fs::read(p.join("1.atavia")).unwrap()).unwrap();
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
    for zly in [b"\xFF\xD8\xFF\xE0 obrazok".to_vec(), Vec::new(), b"ahoj".to_vec(), useknuty, databaza] {
        k.odloz(&zly).unwrap();
        assert!(matches!(k.preved(None), Err(Chyba::Ina(_))));
        assert!(k.stromy().is_empty());
        assert!(!p.join("caka-na-prevod").exists());
    }
    assert!(matches!(k.otvor(9, None), Err(Chyba::Ina(_))));
    assert!(!p.join("9.atavia").exists());
    std::fs::remove_dir_all(p).unwrap();
}
