//! Most pre skúšky obrazoviek v prehliadači (`skusky/obrazovky.mjs`): číta príkazy po riadkoch
//! zo štandardného vstupu a volá tú istú knižnicu ako aplikácia.
//! Argumenty: priečinok aplikácie, súbor na otvorenie, súbor na uloženie.
use rodokmen_lib::kniznica::{Chyba, Kniznica};
use serde_json::{Value, json};
use std::io::{BufRead, Write};

fn von<T: serde::Serialize>(r: Result<T, Chyba>) -> Value {
    match r {
        Ok(v) => json!({ "ok": v }),
        Err(e) => json!({ "chyba": e }),
    }
}

fn main() {
    atavia_core::i18n::set_language(atavia_core::i18n::Lang::Sk);
    let a: Vec<String> = std::env::args().collect();
    let mut k = Kniznica::nova(a[1].clone().into()).unwrap();
    for riadok in std::io::stdin().lock().lines() {
        let v: Value = serde_json::from_str(&riadok.unwrap()).unwrap();
        let u = &v["udaje"];
        let heslo = u["heslo"].as_str();
        let cislo = |n: &str| u[n].as_i64().unwrap();
        fn z<T: serde::de::DeserializeOwned>(v: &Value) -> T {
            serde_json::from_value(v.clone()).unwrap()
        }
        let r = match v["prikaz"].as_str().unwrap() {
            "stromy" => json!({ "ok": k.stromy() }),
            "vyber_subor" => {
                // po prvom uložení sa otvára práve uložený súbor, ako keby prišiel z počítača
                let zdroj = if std::path::Path::new(&a[3]).exists() {
                    &a[3]
                } else {
                    &a[2]
                };
                von(k.odloz(&std::fs::read(zdroj).unwrap()).map(|()| true))
            }
            "preved" => von(k.preved(heslo)),
            "zahod_odlozeny" => json!({ "ok": k.zahod_odlozeny() }),
            "otvor" => von(k.otvor(cislo("id") as u32, heslo)),
            "karta" => von(k.karta_s_hrobom(cislo("id"))),
            "predkovia" => von(k.predkovia(cislo("id"), cislo("generacii") as u8)),
            "potomkovia" => von(k.potomkovia(cislo("id"), cislo("generacii") as u8)),
            "odstran" => von(k.odstran(cislo("id") as u32)),
            "miesta" => von(k.miesta()),
            "skontroluj_datum" => {
                json!({ "ok": atavia_core::check_date(u["text"].as_str().unwrap()) })
            }
            "uprav_osobu" => von(k.uprav_osobu(cislo("id"), &z(&u["udaje"]))),
            "pridaj_pribuzneho" => von(k.pridaj_pribuzneho(
                cislo("osoba"),
                z(&u["vztah"]),
                &z(&u["zdroj"]),
                z(&u["lenJemu"]),
            )),
            "uprav_zvazok" => von(k.uprav_zvazok(
                cislo("rodina"),
                u["druh"].as_str().unwrap(),
                &z::<Vec<_>>(&u["udalosti"]),
            )),
            "pridaj_fotky" => von(k.pridaj_fotky(cislo("osoba"), &z::<Vec<_>>(&u["fotky"]))),
            "fotka" => von(k.fotka(cislo("id"))),
            "uprav_fotku" => von(k.uprav_fotku(cislo("id"), &z(&u["udaje"]))),
            "odober_fotku" => von(k.odober_fotku(cislo("id"), u["osoba"].as_i64())),
            "nastav_portret" => {
                von(k.nastav_portret(cislo("osoba"), z(&u["vyrez"]), z(&u["fotka"])))
            }
            "vyrocia" => von(k.vyrocia(z(&u["dnes"]), z(&u["dni"]))),
            "statistika" => von(k.statistika(z(&u["dnes"]))),
            "mapa_miest" => von(k.mapa(z(&u["okolo"]))),
            "navrhy_poloh" => von(k.navrhy_poloh()),
            "dopln_polohy" => von(k.dopln_polohy(&z::<Vec<_>>(&u["polohy"]))),
            "zdroj_mapy" => json!({ "ok": null }),
            "naviguj" => von(k.odkaz_na_miesto(u["miesto"].as_str().unwrap())),
            "casova_os" => von(k.casova_os(z(&u["okolo"]))),
            "udalosti_osi" => von(k.udalosti_osi()),
            "fotky_s_polohou" => von(k.fotky_s_polohou(cislo("osoba"))),
            "poloha_zo_snimky" => {
                use base64::Engine;
                let data = base64::engine::general_purpose::STANDARD
                    .decode(u["data"].as_str().unwrap())
                    .unwrap();
                json!({ "ok": rodokmen_lib::exif::poloha(&data) })
            }
            "uloz_hrob" => von(k.uloz_hrob(
                cislo("osoba"),
                &z(&u["udaje"]),
                &z(&u["hrob"]),
                z(&u["fotka"]),
            )),
            "pramene" => von(k.pramene()),
            "pouzitia_pramena" => von(k.pouzitia_pramena(cislo("id"))),
            "co_doklada" => {
                von(k.co_doklada(cislo("osoba"), &z::<Vec<_>>(&u["ostatni"]), z(&u["zapis"])))
            }
            "uloz_zapis" => von(k.uloz_zapis(
                cislo("osoba"),
                &z::<Vec<_>>(&u["ostatni"]),
                z(&u["zapis"]),
                u["pramen"].as_str().unwrap(),
                &z::<Vec<_>>(&u["fotky"]),
            )),
            "zmaz_zapis" => von(k.zmaz_zapis(cislo("osoba"), z(&u["zapis"]))),
            "uprav_pramen" => von(k.uprav_pramen(cislo("id"), &z(&u["udaje"]))),
            "zmaz_pramen" => von(k.zmaz_pramen(cislo("id"))),
            "spoj_pramene" => von(k.spoj_pramene(cislo("ostane"), cislo("zanikne"))),
            "zdvojene" => von(k.zdvojene()),
            "porovnaj_osoby" => von(k.porovnaj_osoby(cislo("ostane"), cislo("zanikne"))),
            "zluc_osoby" => von(k.zluc_osoby(cislo("ostane"), cislo("zanikne"), &z(&u["volby"]))),
            "nie_su_totozne" => von(k.nie_su_totozne(cislo("a"), cislo("b"))),
            "otvor_odkaz" => {
                json!({ "ok": rodokmen_lib::webova_adresa(u["adresa"].as_str().unwrap()) })
            }
            "skupiny" => von(k.skupiny()),
            "podklad" => von(k.podklad()),
            "vlastne_udaje" => von(k.vlastne_udaje()),
            "nova_osoba" => von(k.nova_osoba(&z(&u["udaje"]))),
            "zamkni_osobu" => von(k.zamkni_osobu(cislo("id"), z(&u["zamknuta"]))),
            "vztah_dietata" => von(k.vztah_dietata(
                cislo("dieta"),
                cislo("rodina"),
                cislo("rodic"),
                u["vztah"].as_str().unwrap(),
            )),
            "zamknutych" => von(k.zamknutych()),
            "zamkni_vsetky" => von(k.zamkni_vsetky(z(&u["zamknut"]))),
            "odpoj" => von(k.odpoj(z(&u["vazba"]))),
            "nova_skupina" => von(k.nova_skupina(u["nazov"].as_str().unwrap())),
            "premenuj_strom" => von(k.premenuj_strom(u["nazov"].as_str().unwrap())),
            "pomenuj_udaj" => {
                von(k.pomenuj_udaj(cislo("cislo") as usize, u["nazov"].as_str().unwrap()))
            }
            "uvodna_osoba" => von(k.uvodna_osoba(u["osoba"].as_i64())),
            "nastavenia" => json!({ "ok": k.nastavenia() }),
            "uloz_nastavenia" => von(k.uloz_nastavenia(&u["nastavenia"])),
            "zmaz_osobu" => von(k.zmaz_osobu(cislo("id"))),
            "porovnaj" => von(k.porovnaj(cislo("stary") as u32, heslo)),
            "nahrad" => von(k.nahrad(cislo("stary") as u32, heslo)),
            "historia" => von(k.historia()),
            "krok" => von(k.krok(z(&u["spat"]))),
            "uloz_subor" => von(k.subor().and_then(|(id, _, obsah)| {
                std::fs::write(&a[3], obsah)?;
                k.ulozene_mimo(id)
            })),
            "uloz_gedcom" => von(k.gedcom(z(&u["fotky"]), z(&u["skry"])).and_then(|g| {
                std::fs::write(format!("{}.ged", a[3]), &g.obsah)?;
                Ok(g)
            })),
            "uloz_pdf" => {
                use base64::Engine;
                let data = base64::engine::general_purpose::STANDARD
                    .decode(u["data"].as_str().unwrap())
                    .unwrap();
                std::fs::write(format!("{}.pdf", a[3]), data).unwrap();
                json!({ "ok": true })
            }
            "zalohy" => von(k.zalohy()),
            "obnov" => von(k.obnov(u["zaloha"].as_str().unwrap())),
            "obrazok" => {
                json!({ "ok": k.obrazok(cislo("strom") as u32, cislo("id")).map(|m| m.1) })
            }
            p => panic!("neznámy príkaz {p}"),
        };
        println!("{}", json!({ "n": v["n"], "r": r }));
        std::io::stdout().flush().unwrap();
    }
}
