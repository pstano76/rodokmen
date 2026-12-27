//! Poloha, ktorú fotoaparát zapísal do snímky (EXIF, časť GPS).

/// Zemepisná šírka a dĺžka zo snímky. `None`, keď v nej poloha nie je alebo je nezmyselná.
///
/// Hlavička sa hľadá podľa značky „Exif“, preto stačí začiatok súboru a na jeho type nezáleží.
pub fn poloha(data: &[u8]) -> Option<(f64, f64)> {
    let znacka = b"Exif\0\0";
    let od = data.windows(znacka.len()).position(|w| w == znacka)? + znacka.len();
    let t = Tiff::nova(data.get(od..)?)?;
    let gps = t.u32(t.polozka(t.u32(4)? as usize, 0x8825)? + 8)? as usize;
    let sirka = t.stupne(gps, 1, 2, b'S')?;
    let dlzka = t.stupne(gps, 3, 4, b'W')?;
    // fotoaparát bez signálu niekedy zapíše samé nuly
    let platna = sirka.abs() <= 90.0 && dlzka.abs() <= 180.0 && (sirka != 0.0 || dlzka != 0.0);
    platna.then_some((sirka, dlzka))
}

struct Tiff<'a> {
    data: &'a [u8],
    male: bool,
}

impl<'a> Tiff<'a> {
    fn nova(data: &'a [u8]) -> Option<Self> {
        let male = match data.get(..4)? {
            b"II*\0" => true,
            b"MM\0*" => false,
            _ => return None,
        };
        Some(Self { data, male })
    }

    fn u16(&self, i: usize) -> Option<u16> {
        let b: [u8; 2] = self.data.get(i..i.checked_add(2)?)?.try_into().ok()?;
        Some(if self.male {
            u16::from_le_bytes(b)
        } else {
            u16::from_be_bytes(b)
        })
    }

    fn u32(&self, i: usize) -> Option<u32> {
        let b: [u8; 4] = self.data.get(i..i.checked_add(4)?)?.try_into().ok()?;
        Some(if self.male {
            u32::from_le_bytes(b)
        } else {
            u32::from_be_bytes(b)
        })
    }

    /// Kde v zozname `zoznam` leží položka s číslom `cislo`.
    fn polozka(&self, zoznam: usize, cislo: u16) -> Option<usize> {
        let pocet = self.u16(zoznam)? as usize;
        (0..pocet)
            .map(|n| zoznam + 2 + n * 12)
            .find(|&i| self.u16(i) == Some(cislo))
    }

    /// Stupne, minúty a sekundy ako tri zlomky; `zaporna` je písmeno opačnej pologule.
    fn stupne(&self, gps: usize, strana: u16, hodnota: u16, zaporna: u8) -> Option<f64> {
        let pismeno = *self.data.get(self.polozka(gps, strana)? + 8)?;
        let od = self.u32(self.polozka(gps, hodnota)? + 8)? as usize;
        let zlomok = |n: usize| -> Option<f64> {
            let i = od.checked_add(n * 8)?;
            let (citatel, menovatel) = (self.u32(i)?, self.u32(i.checked_add(4)?)?);
            match (citatel, menovatel) {
                (0, 0) => Some(0.0),
                (_, 0) => None,
                (a, b) => Some(f64::from(a) / f64::from(b)),
            }
        };
        let s = zlomok(0)? + zlomok(1)? / 60.0 + zlomok(2)? / 3600.0;
        Some(if pismeno.eq_ignore_ascii_case(&zaporna) {
            -s
        } else {
            s
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// JPEG s hlavičkou EXIF, v ktorej je len poloha.
    fn snimka(male: bool, sirka: (u8, [u32; 6]), dlzka: (u8, [u32; 6])) -> Vec<u8> {
        let k = |n: u16| {
            if male {
                n.to_le_bytes()
            } else {
                n.to_be_bytes()
            }
        };
        let d = |n: u32| {
            if male {
                n.to_le_bytes()
            } else {
                n.to_be_bytes()
            }
        };
        let mut t: Vec<u8> = if male { b"II*\0" } else { b"MM\0*" }.to_vec();
        t.extend(d(8));
        // hlavný zoznam: jediná položka, odkaz na zoznam GPS na mieste 26
        t.extend(k(1));
        t.extend([k(0x8825), k(4)].concat());
        t.extend([d(1), d(26), d(0)].concat());
        // zoznam GPS: strana a tri zlomky, dvakrát; zlomky začínajú na 26 + 2 + 48 + 4 = 80
        t.extend(k(4));
        for (n, (pismeno, _)) in [sirka, dlzka].iter().enumerate() {
            let n = n as u16;
            t.extend([k(n * 2 + 1), k(2)].concat());
            t.extend(d(2));
            t.extend([*pismeno, 0, 0, 0]);
            t.extend([k(n * 2 + 2), k(5)].concat());
            t.extend([d(3), d(80 + 24 * u32::from(n))].concat());
        }
        t.extend(d(0));
        for (_, cisla) in [sirka, dlzka] {
            for c in cisla {
                t.extend(d(c));
            }
        }
        let mut von = vec![0xFF, 0xD8, 0xFF, 0xE1];
        von.extend((t.len() as u16 + 8).to_be_bytes());
        von.extend(b"Exif\0\0");
        von.extend(t);
        von.extend([0xFF, 0xD9]);
        von
    }

    #[test]
    fn precita_polohu_zo_snimky() {
        for male in [true, false] {
            // 49° 26' 6,0" s. š., 18° 47' 20,04" v. d.
            let s = snimka(
                male,
                (b'N', [49, 1, 26, 1, 600, 100]),
                (b'E', [18, 1, 47, 1, 2004, 100]),
            );
            let (a, b) = poloha(&s).unwrap();
            assert!((a - 49.435).abs() < 1e-6 && (b - 18.788_9).abs() < 1e-6);
            // južná a západná pologuľa
            let s = snimka(
                male,
                (b'S', [33, 1, 54, 1, 0, 1]),
                (b'W', [70, 1, 30, 1, 0, 1]),
            );
            let (a, b) = poloha(&s).unwrap();
            assert!((a + 33.9).abs() < 1e-6 && (b + 70.5).abs() < 1e-6);
        }
    }

    #[test]
    fn bez_polohy_alebo_poskodena_nic_nevrati() {
        assert_eq!(poloha(b""), None);
        assert_eq!(poloha(&[0xFF, 0xD8, 0xFF, 0xD9]), None);
        assert_eq!(poloha(b"Exif\0\0"), None);
        let nuly = snimka(true, (0, [0; 6]), (0, [0; 6]));
        assert_eq!(poloha(&nuly), None);
        let mimo = snimka(
            true,
            (b'N', [95, 1, 0, 1, 0, 1]),
            (b'E', [18, 1, 0, 1, 0, 1]),
        );
        assert_eq!(poloha(&mimo), None);
        // odrezaná na ktoromkoľvek mieste nesmie spadnúť
        let cela = snimka(
            true,
            (b'N', [49, 1, 26, 1, 0, 1]),
            (b'E', [18, 1, 47, 1, 0, 1]),
        );
        for n in 0..cela.len() {
            let _ = poloha(&cela[..n]);
        }
        let mut zla = cela.clone();
        for i in 0..zla.len() {
            let bolo = std::mem::replace(&mut zla[i], 0xFF);
            let _ = poloha(&zla);
            zla[i] = bolo;
        }
    }
}
