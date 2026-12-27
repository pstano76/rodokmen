//! Rodokmeň pre Android: príkazy, ktoré volá okno. Celá práca s údajmi je v `kniznica.rs`
//! a v prevzatom jadre Atavia 2 (`jadro/`).

pub mod kniznica;

use std::sync::Mutex;

use kniznica::{Chyba, Kniznica, Otvoreny, Strom};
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
fn karta(stav: Stav, id: i64) -> Result<atavia_core::PersonCard, Chyba> {
    zamkni(&stav).karta(id)
}

#[tauri::command]
fn odstran(stav: Stav, id: u32) -> Result<(), Chyba> {
    zamkni(&stav).odstran(id)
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
        .setup(|app| {
            let priecinok = app.path().app_data_dir()?.join("rodokmene");
            app.manage(Mutex::new(Kniznica::nova(priecinok)?));
            Ok(())
        })
        .register_uri_scheme_protocol("media", |ctx, ziadost| {
            obrazok(ctx.app_handle(), ziadost.uri().path())
        })
        .invoke_handler(tauri::generate_handler![
            stromy,
            vyber_subor,
            preved,
            zahod_odlozeny,
            otvor,
            karta,
            odstran
        ])
        .run(tauri::generate_context!())
        .expect("spustenie aplikácie");
}
