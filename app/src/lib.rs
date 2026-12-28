//! Rodokmeň pre Android: príkazy, ktoré volá okno. Celá práca s údajmi je v `kniznica.rs`
//! a v prevzatom jadre Atavia 2 (`jadro/`).

pub mod exif;
pub mod kniznica;
pub mod mapa;

use std::sync::Mutex;

use atavia_core::calendar::anniversaries::Anniversary;
use atavia_core::calendar::{TreeStatistics, Ymd};
use atavia_core::media::merge::MergeChoices;
use atavia_core::media::{MediaEdit, MediaItem};
use atavia_core::places::gazetteer::CoordinateItem;
use atavia_core::places::map::MapData;
use atavia_core::safety::BackupInfo;
use atavia_core::search::duplicates::DuplicatePair;
use atavia_core::search::merge_persons::PersonMergePreview;
use atavia_core::sources::{Citation, RecordGroup, SourceData, SourceInfo, SourceUse};
use atavia_core::timeline::TimelineData;
use atavia_core::{EventData, HistoryState, PersonData, Relative, RelativeSource};
use kniznica::hrob::{Karta, NovyHrob, PolohaFotky};
use kniznica::{
    Chyba, Gedcom, Kniznica, NavrhyPoloh, NovaFotka, Otvoreny, Podklad, Potomok, Predok, Rozdiel,
    Skupina, Strom, Vazba, Zmeneny, nazov_suboru,
};
use tauri::http::{Response, StatusCode};
use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_fs::FsExt;

type Stav<'a> = State<'a, Mutex<Kniznica>>;

fn zamkni<'a>(stav: &'a Stav) -> std::sync::MutexGuard<'a, Kniznica> {
    // pád jedného príkazu nesmie zablokovať zvyšok aplikácie
    stav.lock().unwrap_or_else(|e| e.into_inner())
}

#[tauri::command]
fn stromy(stav: Stav) -> Vec<Strom> {
    zamkni(&stav).stromy()
}

/// Nechá vybrať súbor a odloží ho na prevod. `false` = používateľ výber zrušil.
#[tauri::command(async)]
fn vyber_subor(app: tauri::AppHandle, stav: Stav) -> Result<bool, Chyba> {
    // skúšky na počítači nevedia ovládať systémové okno výberu
    #[cfg(debug_assertions)]
    if let Ok(cesta) = std::env::var("RODOKMEN_SKUSKA") {
        zamkni(&stav).odloz(&std::fs::read(cesta)?)?;
        return Ok(true);
    }
    let Some(subor) = app.dialog().file().blocking_pick_file() else {
        return Ok(false);
    };
    let obsah = app.fs().read(subor)?;
    zamkni(&stav).odloz(&obsah)?;
    Ok(true)
}

#[tauri::command(async)]
fn preved(stav: Stav, heslo: Option<String>) -> Result<Otvoreny, Chyba> {
    zamkni(&stav).preved(heslo.as_deref())
}

#[tauri::command]
fn zahod_odlozeny(stav: Stav) {
    zamkni(&stav).zahod_odlozeny();
}

#[tauri::command(async)]
fn otvor(stav: Stav, id: u32, heslo: Option<String>) -> Result<Otvoreny, Chyba> {
    zamkni(&stav).otvor(id, heslo.as_deref())
}

#[tauri::command(async)]
fn karta(stav: Stav, id: i64) -> Result<Karta, Chyba> {
    zamkni(&stav).karta_s_hrobom(id)
}

#[tauri::command(async)]
fn fotky_s_polohou(stav: Stav, osoba: i64) -> Result<Vec<PolohaFotky>, Chyba> {
    zamkni(&stav).fotky_s_polohou(osoba)
}

/// Poloha z vybranej fotky, stačí jej začiatok v base64.
#[tauri::command(async)]
fn poloha_zo_snimky(data: String) -> Option<(f64, f64)> {
    use base64::Engine;
    let obsah = base64::engine::general_purpose::STANDARD
        .decode(data)
        .ok()?;
    exif::poloha(&obsah)
}

#[tauri::command(async)]
fn uloz_hrob(
    stav: Stav,
    osoba: i64,
    udaje: PersonData,
    hrob: NovyHrob,
    fotka: Option<NovaFotka>,
) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).uloz_hrob(osoba, &udaje, &hrob, fotka)
}

#[tauri::command(async)]
fn predkovia(stav: Stav, id: i64, generacii: u8) -> Result<Predok, Chyba> {
    zamkni(&stav).predkovia(id, generacii.min(6))
}

#[tauri::command(async)]
fn potomkovia(stav: Stav, id: i64, generacii: u8) -> Result<Potomok, Chyba> {
    zamkni(&stav).potomkovia(id, generacii.min(6))
}

#[tauri::command]
fn odstran(stav: Stav, id: u32) -> Result<(), Chyba> {
    zamkni(&stav).odstran(id)
}

#[tauri::command(async)]
fn miesta(stav: Stav) -> Result<Vec<String>, Chyba> {
    zamkni(&stav).miesta()
}

/// Upozornenie k zapísanému dátumu; `None`, keď mu program rozumie.
#[tauri::command]
fn skontroluj_datum(text: String) -> Option<String> {
    if text.trim().is_empty() {
        return None;
    }
    atavia_core::check_date(&text)
}

#[tauri::command(async)]
fn uprav_osobu(stav: Stav, id: i64, udaje: PersonData) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).uprav_osobu(id, &udaje)
}

#[tauri::command(async)]
fn pridaj_pribuzneho(
    stav: Stav,
    osoba: i64,
    vztah: Relative,
    zdroj: RelativeSource,
    len_jemu: bool,
) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).pridaj_pribuzneho(osoba, vztah, &zdroj, len_jemu)
}

#[tauri::command(async)]
fn zmaz_osobu(stav: Stav, id: i64) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).zmaz_osobu(id)
}

#[tauri::command(async)]
fn porovnaj(stav: Stav, stary: u32, heslo: Option<String>) -> Result<Rozdiel, Chyba> {
    zamkni(&stav).porovnaj(stary, heslo.as_deref())
}

#[tauri::command(async)]
fn nahrad(stav: Stav, stary: u32, heslo: Option<String>) -> Result<Otvoreny, Chyba> {
    zamkni(&stav).nahrad(stary, heslo.as_deref())
}

#[tauri::command(async)]
fn pridaj_fotky(stav: Stav, osoba: i64, fotky: Vec<NovaFotka>) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).pridaj_fotky(osoba, &fotky)
}

#[tauri::command(async)]
fn fotka(stav: Stav, id: i64) -> Result<MediaItem, Chyba> {
    zamkni(&stav).fotka(id)
}

#[tauri::command(async)]
fn uprav_fotku(stav: Stav, id: i64, udaje: MediaEdit) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).uprav_fotku(id, &udaje)
}

#[tauri::command(async)]
fn odober_fotku(stav: Stav, id: i64, osoba: Option<i64>) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).odober_fotku(id, osoba)
}

#[tauri::command(async)]
fn nastav_portret(
    stav: Stav,
    osoba: i64,
    vyrez: Option<String>,
    fotka: Option<i64>,
) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).nastav_portret(osoba, vyrez, fotka)
}

#[tauri::command(async)]
fn vyrocia(stav: Stav, dnes: Ymd, dni: u32) -> Result<Vec<Anniversary>, Chyba> {
    zamkni(&stav).vyrocia(dnes, dni)
}

#[tauri::command(async)]
fn statistika(stav: Stav, dnes: Ymd) -> Result<TreeStatistics, Chyba> {
    zamkni(&stav).statistika(dnes)
}

#[tauri::command(async)]
fn mapa_miest(stav: Stav, okolo: Option<i64>) -> Result<MapData, Chyba> {
    zamkni(&stav).mapa(okolo)
}

#[tauri::command(async)]
fn navrhy_poloh(stav: Stav) -> Result<NavrhyPoloh, Chyba> {
    zamkni(&stav).navrhy_poloh()
}

#[tauri::command(async)]
fn dopln_polohy(stav: Stav, polohy: Vec<CoordinateItem>) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).dopln_polohy(&polohy)
}

#[tauri::command(async)]
fn pramene(stav: Stav) -> Result<Vec<SourceInfo>, Chyba> {
    zamkni(&stav).pramene()
}

#[tauri::command(async)]
fn pouzitia_pramena(stav: Stav, id: i64) -> Result<Vec<SourceUse>, Chyba> {
    zamkni(&stav).pouzitia_pramena(id)
}

#[tauri::command(async)]
fn co_doklada(
    stav: Stav,
    osoba: i64,
    ostatni: Vec<i64>,
    zapis: Option<i64>,
) -> Result<Vec<RecordGroup>, Chyba> {
    zamkni(&stav).co_doklada(osoba, &ostatni, zapis)
}

#[tauri::command(async)]
fn uloz_zapis(
    stav: Stav,
    osoba: i64,
    ostatni: Vec<i64>,
    zapis: Citation,
    pramen: String,
    fotky: Vec<NovaFotka>,
) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).uloz_zapis(osoba, &ostatni, zapis, &pramen, &fotky)
}

#[tauri::command(async)]
fn zmaz_zapis(stav: Stav, osoba: i64, zapis: Citation) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).zmaz_zapis(osoba, zapis)
}

#[tauri::command(async)]
fn uprav_pramen(stav: Stav, id: i64, udaje: SourceData) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).uprav_pramen(id, &udaje)
}

#[tauri::command(async)]
fn zmaz_pramen(stav: Stav, id: i64) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).zmaz_pramen(id)
}

#[tauri::command(async)]
fn spoj_pramene(stav: Stav, ostane: i64, zanikne: i64) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).spoj_pramene(ostane, zanikne)
}

#[tauri::command(async)]
fn zdvojene(stav: Stav) -> Result<Vec<DuplicatePair>, Chyba> {
    zamkni(&stav).zdvojene()
}

#[tauri::command(async)]
fn porovnaj_osoby(stav: Stav, ostane: i64, zanikne: i64) -> Result<PersonMergePreview, Chyba> {
    zamkni(&stav).porovnaj_osoby(ostane, zanikne)
}

#[tauri::command(async)]
fn zluc_osoby(
    stav: Stav,
    ostane: i64,
    zanikne: i64,
    volby: MergeChoices,
) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).zluc_osoby(ostane, zanikne, &volby)
}

#[tauri::command(async)]
fn nie_su_totozne(stav: Stav, a: i64, b: i64) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).nie_su_totozne(a, b)
}

/// Odkaz zapísaný pri prameni otvorí prehliadač. Iné než webové adresy sa neotvárajú.
#[tauri::command(async)]
fn otvor_odkaz(app: tauri::AppHandle, adresa: String) -> Result<(), Chyba> {
    use tauri_plugin_opener::OpenerExt;
    let adresa = webova_adresa(&adresa)
        .ok_or_else(|| Chyba::Ina("Toto nie je webová adresa, nedá sa otvoriť.".into()))?;
    app.opener()
        .open_url(adresa, None::<&str>)
        .map_err(|e| Chyba::Ina(e.to_string()))
}

/// Adresa s doplneným `https://`; `None`, keď to nie je webová stránka.
pub fn webova_adresa(text: &str) -> Option<String> {
    let t = text.trim();
    let male = t.to_ascii_lowercase();
    if t.is_empty() || t.contains(char::is_whitespace) || t.contains(char::is_control) {
        None
    } else if male.starts_with("https://") || male.starts_with("http://") {
        Some(t.to_string())
    } else {
        let domena = t.split('/').next()?;
        let (meno, koncovka) = domena.rsplit_once('.')?;
        let ok = !meno.is_empty()
            && !domena.contains(':')
            && koncovka.len() > 1
            && koncovka.chars().all(|z| z.is_ascii_alphabetic());
        ok.then(|| format!("https://{t}"))
    }
}

/// Stránka s licenciou mapy, žiadajú to pravidlá OpenStreetMap.
#[tauri::command(async)]
fn zdroj_mapy(app: tauri::AppHandle) -> Result<(), Chyba> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url("https://www.openstreetmap.org/copyright", None::<&str>)
        .map_err(|e| Chyba::Ina(e.to_string()))
}

/// Otvorí miesto v mapovej aplikácii, ktorú si vyberie používateľ.
#[tauri::command(async)]
fn naviguj(app: tauri::AppHandle, stav: Stav, miesto: String) -> Result<(), Chyba> {
    use tauri_plugin_opener::OpenerExt;
    let odkaz = zamkni(&stav).odkaz_na_miesto(&miesto)?;
    app.opener().open_url(odkaz, None::<&str>).map_err(|_| {
        Chyba::Ina("V zariadení nie je aplikácia, ktorá by miesto otvorila (napríklad Google Maps, Mapy.com alebo OsmAnd).".into())
    })
}

#[tauri::command(async)]
fn casova_os(stav: Stav, okolo: Option<i64>) -> Result<TimelineData, Chyba> {
    zamkni(&stav).casova_os(okolo)
}

#[tauri::command(async)]
fn udalosti_osi(stav: Stav) -> Result<String, Chyba> {
    zamkni(&stav).udalosti_osi()
}

#[tauri::command(async)]
fn skupiny(stav: Stav) -> Result<Vec<Skupina>, Chyba> {
    zamkni(&stav).skupiny()
}

#[tauri::command(async)]
fn podklad(stav: Stav) -> Result<Podklad, Chyba> {
    zamkni(&stav).podklad()
}

#[tauri::command(async)]
fn vlastne_udaje(stav: Stav) -> Result<Vec<String>, Chyba> {
    zamkni(&stav).vlastne_udaje()
}

#[tauri::command(async)]
fn nova_osoba(stav: Stav, udaje: PersonData) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).nova_osoba(&udaje)
}

#[tauri::command(async)]
fn zamkni_osobu(stav: Stav, id: i64, zamknuta: bool) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).zamkni_osobu(id, zamknuta)
}

#[tauri::command(async)]
fn zamknutych(stav: Stav) -> Result<usize, Chyba> {
    zamkni(&stav).zamknutych()
}

#[tauri::command(async)]
fn zamkni_vsetky(stav: Stav, zamknut: bool) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).zamkni_vsetky(zamknut)
}

#[tauri::command(async)]
fn vztah_dietata(
    stav: Stav,
    dieta: i64,
    rodina: i64,
    rodic: i64,
    vztah: String,
) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).vztah_dietata(dieta, rodina, rodic, &vztah)
}

#[tauri::command(async)]
fn odpoj(stav: Stav, vazba: Vazba) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).odpoj(vazba)
}

#[tauri::command(async)]
fn nova_skupina(stav: Stav, nazov: String) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).nova_skupina(&nazov)
}

#[tauri::command(async)]
fn premenuj_strom(stav: Stav, nazov: String) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).premenuj_strom(&nazov)
}

#[tauri::command(async)]
fn pomenuj_udaj(stav: Stav, cislo: usize, nazov: String) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).pomenuj_udaj(cislo, &nazov)
}

#[tauri::command(async)]
fn uvodna_osoba(stav: Stav, osoba: Option<i64>) -> Result<Strom, Chyba> {
    zamkni(&stav).uvodna_osoba(osoba)
}

#[tauri::command(async)]
fn uloz_nastavenia(stav: Stav, nastavenia: serde_json::Value) -> Result<(), Chyba> {
    zamkni(&stav).uloz_nastavenia(&nastavenia)
}

#[tauri::command]
fn nastavenia(stav: Stav) -> serde_json::Value {
    zamkni(&stav).nastavenia()
}

#[tauri::command(async)]
fn uprav_zvazok(
    stav: Stav,
    rodina: i64,
    druh: String,
    udalosti: Vec<EventData>,
) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).uprav_zvazok(rodina, &druh, &udalosti)
}

#[tauri::command]
fn historia(stav: Stav) -> Result<HistoryState, Chyba> {
    zamkni(&stav).historia()
}

#[tauri::command(async)]
fn krok(stav: Stav, spat: bool) -> Result<Zmeneny, Chyba> {
    zamkni(&stav).krok(spat)
}

/// Zapíše súbor tam, kam používateľ vyberie. `false` = výber zrušil.
fn zapis_von(app: &tauri::AppHandle, nazov: &str, obsah: &[u8]) -> Result<bool, Chyba> {
    use std::io::Write;
    #[cfg(debug_assertions)]
    let skuska = std::env::var("RODOKMEN_SKUSKA_ULOZ").ok();
    #[cfg(not(debug_assertions))]
    let skuska: Option<String> = None;
    let ciel = match skuska {
        Some(cesta) => Some(std::path::PathBuf::from(cesta).into()),
        None => app
            .dialog()
            .file()
            .set_file_name(nazov)
            .blocking_save_file(),
    };
    let Some(ciel) = ciel else {
        return Ok(false);
    };
    let mut volby = tauri_plugin_fs::OpenOptions::new();
    volby.write(true).create(true).truncate(true);
    let mut subor = app.fs().open(ciel, volby)?;
    subor.write_all(obsah)?;
    subor.flush()?;
    // niektoré cloudové úložiská vynútený zápis nepodporujú, súbor je aj tak zapísaný
    let _ = subor.sync_all();
    Ok(true)
}

/// Uloží rodokmeň do súboru, ktorý používateľ vyberie. `None` = výber zrušil.
#[tauri::command(async)]
fn uloz_subor(app: tauri::AppHandle, stav: Stav) -> Result<Option<Strom>, Chyba> {
    let (id, nazov, obsah) = zamkni(&stav).subor()?;
    if !zapis_von(&app, &nazov, &obsah)? {
        return Ok(None);
    }
    zamkni(&stav).ulozene_mimo(id).map(Some)
}

/// `None` = výber miesta používateľ zrušil.
#[tauri::command(async)]
fn uloz_gedcom(
    app: tauri::AppHandle,
    stav: Stav,
    fotky: bool,
    skry: bool,
) -> Result<Option<Gedcom>, Chyba> {
    let g = zamkni(&stav).gedcom(fotky, skry)?;
    Ok(zapis_von(&app, &g.nazov, &g.obsah)?.then_some(g))
}

/// PDF pripravené v okne, `data` v base64.
#[tauri::command(async)]
fn uloz_pdf(app: tauri::AppHandle, nazov: String, data: String) -> Result<bool, Chyba> {
    use base64::Engine;
    let obsah = base64::engine::general_purpose::STANDARD
        .decode(data)
        .map_err(|e| Chyba::Ina(e.to_string()))?;
    zapis_von(&app, &format!("{}.pdf", nazov_suboru(&nazov)), &obsah)
}

#[tauri::command(async)]
fn zalohy(stav: Stav) -> Result<Vec<BackupInfo>, Chyba> {
    zamkni(&stav).zalohy()
}

#[tauri::command(async)]
fn obnov(stav: Stav, zaloha: String) -> Result<Otvoreny, Chyba> {
    zamkni(&stav).obnov(&zaloha)
}

/// Obrázky na adrese `media:/<rodokmeň>/<obrázok>`.
fn obrazok(app: &tauri::AppHandle, cesta: &str) -> Response<Vec<u8>> {
    let cesta = cesta.trim_matches('/').replace("%2F", "/");
    let najdeny = cesta.split_once('/').and_then(|(strom, id)| {
        let stav = app.state::<Mutex<Kniznica>>();
        zamkni(&stav).obrazok(strom.parse().ok()?, id.parse().ok()?)
    });
    let odpoved = match najdeny {
        Some((typ, data)) => Response::builder()
            .header("Content-Type", mime(&typ))
            .header("Cache-Control", "no-store")
            // bez toho by sa z fotky nedal urobiť výrez na portrét
            .header("Access-Control-Allow-Origin", "*")
            .body(data),
        None => Response::builder()
            .status(StatusCode::NOT_FOUND)
            .body(Vec::new()),
    };
    odpoved.expect("odpoveď")
}

fn mime(typ: &str) -> &'static str {
    match typ.trim_start_matches('.').to_ascii_lowercase().as_str() {
        "png" => "image/png",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        "webp" => "image/webp",
        _ => "image/jpeg",
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    atavia_core::i18n::set_language(atavia_core::i18n::Lang::Sk);
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let priecinok = app.path().app_data_dir()?.join("rodokmene");
            app.manage(Mutex::new(Kniznica::nova(priecinok)?));
            let mapa = mapa::Mapa::nova(&app.path().app_cache_dir()?.join("mapa"));
            app.manage(std::sync::Arc::new(mapa));
            // Snímky z fotoaparátu si Android odkladá do priečinka aplikácie a sám ich nemaže.
            // Uložené fotky sú už v rodokmeni. Inde než na Androide je to priečinok používateľa!
            #[cfg(target_os = "android")]
            if let Ok(dir) = app.path().picture_dir() {
                for f in std::fs::read_dir(dir).into_iter().flatten().flatten() {
                    if f.file_name().to_string_lossy().starts_with("JPEG_") {
                        let _ = std::fs::remove_file(f.path());
                    }
                }
            }
            Ok(())
        })
        .register_uri_scheme_protocol("media", |ctx, ziadost| {
            obrazok(ctx.app_handle(), ziadost.uri().path())
        })
        .register_asynchronous_uri_scheme_protocol("mapa", |ctx, ziadost, odpovedz| {
            let mapa = ctx
                .app_handle()
                .state::<std::sync::Arc<mapa::Mapa>>()
                .inner()
                .clone();
            let cesta = ziadost.uri().path().to_string();
            // sťahovanie nesmie blokovať okno
            tauri::async_runtime::spawn_blocking(move || {
                let data =
                    mapa::cislo_dlazdice(&cesta).and_then(|(z, x, y)| mapa.dlazdica(z, x, y));
                odpovedz.respond(
                    match data {
                        Some(d) => Response::builder()
                            .header("Content-Type", "image/png")
                            .header("Cache-Control", "max-age=86400")
                            .body(d),
                        None => Response::builder().status(404).body(Vec::new()),
                    }
                    .expect("odpoveď"),
                );
            });
        })
        .invoke_handler(tauri::generate_handler![
            stromy,
            vyber_subor,
            preved,
            zahod_odlozeny,
            otvor,
            karta,
            predkovia,
            potomkovia,
            odstran,
            miesta,
            skontroluj_datum,
            uprav_osobu,
            pridaj_pribuzneho,
            uprav_zvazok,
            nastavenia,
            skupiny,
            podklad,
            vlastne_udaje,
            nova_osoba,
            zamkni_osobu,
            zamknutych,
            zamkni_vsetky,
            vztah_dietata,
            odpoj,
            nova_skupina,
            premenuj_strom,
            pomenuj_udaj,
            uvodna_osoba,
            uloz_nastavenia,
            pridaj_fotky,
            fotka,
            uprav_fotku,
            odober_fotku,
            nastav_portret,
            vyrocia,
            statistika,
            casova_os,
            udalosti_osi,
            fotky_s_polohou,
            poloha_zo_snimky,
            uloz_hrob,
            mapa_miest,
            navrhy_poloh,
            dopln_polohy,
            naviguj,
            zdroj_mapy,
            otvor_odkaz,
            pramene,
            pouzitia_pramena,
            co_doklada,
            uloz_zapis,
            zmaz_zapis,
            uprav_pramen,
            zmaz_pramen,
            spoj_pramene,
            zdvojene,
            porovnaj_osoby,
            zluc_osoby,
            nie_su_totozne,
            zmaz_osobu,
            porovnaj,
            nahrad,
            historia,
            krok,
            uloz_subor,
            uloz_gedcom,
            uloz_pdf,
            zalohy,
            obnov
        ])
        .run(tauri::generate_context!())
        .expect("spustenie aplikácie");
}
