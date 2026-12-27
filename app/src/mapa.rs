//! Podklad mapy z OpenStreetMap a odkaz do navigácie.
//!
//! Sťahuje sa len obrázok dlaždice podľa jej čísla, z rodokmeňa nič. Pravidlá servera
//! (https://operations.osmfoundation.org/policies/tiles/): vlastný názov v požiadavke,
//! uloženie aspoň na 7 dní, overenie zmeny po vypršaní, žiadne sťahovanie dopredu.

use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const SERVER: &str = "https://tile.openstreetmap.org";
const PODPIS: &str = concat!(
    "Rodokmen/",
    env!("CARGO_PKG_VERSION"),
    " (family tree app; +https://github.com/pstano76/rodokmen)"
);
const DEN: u64 = 24 * 3600;
const NAJMENEJ: u64 = 7 * DEN;
const NAJVIAC: u64 = 60 * DEN;
/// Väčšia odpoveď nie je dlaždica.
const VELKOST: u64 = 2 * 1024 * 1024;

pub struct Mapa {
    server: String,
    uloziste: PathBuf,
    agent: ureq::Agent,
}

impl Mapa {
    pub fn nova(uloziste: &Path) -> Self {
        Self::so_serverom(SERVER, uloziste)
    }

    pub fn so_serverom(server: &str, uloziste: &Path) -> Self {
        // OpenSSL je v aplikácii už kvôli šifrovanej databáze; Android vlastné certifikáty
        // knižniciam neponúka, preto pribalené
        let tls = ureq::tls::TlsConfig::builder()
            .provider(ureq::tls::TlsProvider::NativeTls)
            .root_certs(ureq::tls::RootCerts::WebPki)
            .build();
        let agent = ureq::Agent::config_builder()
            .tls_config(tls)
            .user_agent(PODPIS)
            .timeout_global(Some(Duration::from_secs(20)))
            .http_status_as_error(false)
            .build()
            .into();
        Self {
            server: server.trim_end_matches('/').into(),
            uloziste: uloziste.into(),
            agent,
        }
    }

    /// PNG dlaždice, z úložiska alebo zo servera. Bez internetu poslúži aj stará.
    pub fn dlazdica(&self, z: u8, x: u32, y: u32) -> Option<Vec<u8>> {
        let subor = self
            .uloziste
            .join(z.to_string())
            .join(x.to_string())
            .join(format!("{y}.png"));
        let mam = std::fs::read(&subor).ok();
        // vedľa obrázka: dokedy platí a značka verzie zo servera
        let udaje = std::fs::read_to_string(subor.with_extension("txt")).unwrap_or_default();
        let (plati, znacka) = udaje.split_once('\n').unwrap_or((&udaje, ""));
        if mam.is_some() && plati.parse::<u64>().is_ok_and(|t| t > teraz()) {
            return mam;
        }
        let znacka = if mam.is_some() { znacka } else { "" };
        match self.stiahni(z, x, y, znacka) {
            Some(Odpoved::Nova(data, plati, znacka)) => {
                self.uloz(&subor, Some(&data), plati, &znacka);
                Some(data)
            }
            Some(Odpoved::Nezmenena(plati)) => {
                self.uloz(&subor, None, plati, znacka);
                mam
            }
            None => mam,
        }
    }

    fn stiahni(&self, z: u8, x: u32, y: u32, znacka: &str) -> Option<Odpoved> {
        let mut ziadost = self
            .agent
            .get(format!("{}/{z}/{x}/{y}.png", self.server))
            .header("Accept", "image/png");
        if !znacka.is_empty() {
            ziadost = ziadost.header("If-None-Match", znacka);
        }
        let mut o = ziadost.call().ok()?;
        let hlavicka = |n: &str| Some(o.headers().get(n)?.to_str().ok()?.to_string());
        let vydrzi = hlavicka("cache-control")
            .and_then(|h| {
                h.split(',')
                    .find_map(|c| c.trim().strip_prefix("max-age=")?.parse::<u64>().ok())
            })
            .unwrap_or(NAJMENEJ)
            .clamp(NAJMENEJ, NAJVIAC);
        let plati = teraz() + vydrzi;
        match o.status().as_u16() {
            304 => Some(Odpoved::Nezmenena(plati)),
            200 => {
                let znacka = hlavicka("etag").unwrap_or_default();
                let data = o
                    .body_mut()
                    .with_config()
                    .limit(VELKOST)
                    .read_to_vec()
                    .ok()?;
                // hlásenie o chybe nesmie skončiť v úložisku ako mapa
                data.starts_with(b"\x89PNG")
                    .then_some(Odpoved::Nova(data, plati, znacka))
            }
            _ => None,
        }
    }

    /// Neúspech nevadí, dlaždica sa nabudúce stiahne znova.
    fn uloz(&self, subor: &Path, data: Option<&[u8]>, plati: u64, znacka: &str) {
        let zapis = || -> std::io::Result<()> {
            if let Some(d) = subor.parent() {
                std::fs::create_dir_all(d)?;
            }
            if let Some(data) = data {
                let tmp = subor.with_extension("tmp");
                std::fs::write(&tmp, data)?;
                std::fs::rename(&tmp, subor)?;
            }
            std::fs::write(subor.with_extension("txt"), format!("{plati}\n{znacka}"))
        };
        let _ = zapis();
    }
}

enum Odpoved {
    Nova(Vec<u8>, u64, String),
    Nezmenena(u64),
}

fn teraz() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

/// `/<z>/<x>/<y>` z adresy obrázka; mimo rozsahu mapy `None`.
pub fn cislo_dlazdice(cesta: &str) -> Option<(u8, u32, u32)> {
    let cesta = cesta.replace("%2F", "/");
    let mut casti = cesta.trim_matches('/').split('/');
    let z: u8 = casti.next()?.parse().ok()?;
    let x: u32 = casti.next()?.parse().ok()?;
    let y: u32 = casti.next()?.parse().ok()?;
    (z <= 19 && x < 1 << z && y < 1 << z && casti.next().is_none()).then_some((z, x, y))
}

/// Odkaz, ktorý otvorí miesto v mapovej aplikácii podľa výberu používateľa.
/// S polohou ukáže bod, bez nej názov vyhľadá.
pub fn odkaz_navigacie(miesto: &str, poloha: Option<(f64, f64)>) -> String {
    match poloha {
        Some((lat, lon)) => format!("geo:{lat:.6},{lon:.6}?q={lat:.6},{lon:.6}"),
        None => format!("geo:0,0?q={}", zakoduj(miesto.trim())),
    }
}

fn zakoduj(text: &str) -> String {
    text.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (b as char).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::sync::{Arc, Mutex};

    /// Malý server: vráti PNG so značkou, na rovnakú značku odpovie „nezmenené“.
    fn server() -> (String, Arc<Mutex<Vec<String>>>) {
        let s = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let adresa = format!("http://{}", s.local_addr().unwrap());
        let ziadosti = Arc::new(Mutex::new(Vec::new()));
        let z = ziadosti.clone();
        std::thread::spawn(move || {
            for c in s.incoming() {
                let mut c = c.unwrap();
                let mut b = [0; 4096];
                let n = c.read(&mut b).unwrap();
                let text = String::from_utf8_lossy(&b[..n]).to_string();
                let odpoved = if text.contains("/1/1/1.png") {
                    "HTTP/1.1 200 OK\r\nContent-Length: 5\r\nConnection: close\r\n\r\nchyba"
                        .to_string()
                } else if text.to_lowercase().contains("if-none-match: \"a1\"") {
                    "HTTP/1.1 304 Not Modified\r\nCache-Control: max-age=60\r\nConnection: close\r\n\r\n".into()
                } else {
                    "HTTP/1.1 200 OK\r\nETag: \"a1\"\r\nCache-Control: max-age=60\r\nContent-Length: 8\r\nConnection: close\r\n\r\n".into()
                };
                z.lock().unwrap().push(text.clone());
                c.write_all(odpoved.as_bytes()).unwrap();
                if odpoved.ends_with("\r\n\r\n") && odpoved.contains("ETag") {
                    c.write_all(b"\x89PNGmapa").unwrap();
                }
            }
        });
        (adresa, ziadosti)
    }

    #[test]
    fn dlazdice_sa_ukladaju_a_overuju() {
        let dir = std::env::temp_dir().join(format!("rodokmen-mapa-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let (adresa, ziadosti) = server();
        let m = Mapa::so_serverom(&adresa, &dir);
        assert_eq!(m.dlazdica(5, 17, 11).unwrap(), b"\x89PNGmapa");
        assert_eq!(m.dlazdica(5, 17, 11).unwrap(), b"\x89PNGmapa");
        {
            let z = ziadosti.lock().unwrap();
            assert_eq!(z.len(), 1, "druhý raz z úložiska");
            let hlavicky = z[0].to_lowercase();
            assert!(z[0].starts_with("GET /5/17/11.png"));
            assert!(hlavicky.contains("user-agent: rodokmen/"));
            assert!(!hlavicky.contains("referer") && !hlavicky.contains("no-cache"));
        }
        // server dovolil len minútu, pravidlá chcú aspoň 7 dní
        let txt = dir.join("5/17/11.txt");
        let plati: u64 = std::fs::read_to_string(&txt)
            .unwrap()
            .lines()
            .next()
            .unwrap()
            .parse()
            .unwrap();
        assert!(plati >= teraz() + NAJMENEJ - 5);
        // po vypršaní sa len overí, či sa nezmenila
        std::fs::write(&txt, "1\n\"a1\"").unwrap();
        assert_eq!(m.dlazdica(5, 17, 11).unwrap(), b"\x89PNGmapa");
        assert_eq!(ziadosti.lock().unwrap().len(), 2);
        assert!(std::fs::read_to_string(&txt).unwrap().ends_with("\"a1\""));
        // bez internetu poslúži stará, nová nie je
        std::fs::write(&txt, "1\n\"a1\"").unwrap();
        let bez = Mapa::so_serverom("http://127.0.0.1:1", &dir);
        assert!(bez.dlazdica(5, 17, 11).is_some());
        assert!(bez.dlazdica(5, 17, 12).is_none());
        // čo nie je obrázok, sa neuloží
        assert!(m.dlazdica(1, 1, 1).is_none());
        assert!(!dir.join("1/1/1.png").exists());
        std::fs::remove_dir_all(dir).unwrap();
    }

    /// Jedna dlaždica zo skutočného servera. Beží len pri zostavení: `cargo test -- --ignored`.
    #[test]
    #[ignore]
    fn skutocny_server() {
        let dir = std::env::temp_dir().join(format!("rodokmen-osm-{}", std::process::id()));
        let d = Mapa::nova(&dir)
            .dlazdica(5, 17, 11)
            .expect("dlaždica z OpenStreetMap");
        println!("dlaždica 5/17/11: {} bajtov", d.len());
        assert!(d.len() > 1000);
        let txt = std::fs::read_to_string(dir.join("5/17/11.txt")).unwrap();
        println!(
            "platí ešte {} dní, {}",
            (txt.lines().next().unwrap().parse::<u64>().unwrap() - teraz()) / DEN,
            txt.lines().nth(1).unwrap()
        );
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn cisla_a_odkazy() {
        assert_eq!(cislo_dlazdice("/5/17/11"), Some((5, 17, 11)));
        assert_eq!(cislo_dlazdice("/5%2F17%2F11"), Some((5, 17, 11)));
        for zle in ["/5/32/1", "/20/1/1", "/5/1", "/5/1/1/1", "/../../x"] {
            assert_eq!(cislo_dlazdice(zle), None, "{zle}");
        }
        assert_eq!(
            odkaz_navigacie("Čadca", Some((49.43503, 18.78895))),
            "geo:49.435030,18.788950?q=49.435030,18.788950"
        );
        assert_eq!(
            odkaz_navigacie(" Čadca, U Krkov 5 ", None),
            "geo:0,0?q=%C4%8Cadca%2C%20U%20Krkov%205"
        );
    }
}
