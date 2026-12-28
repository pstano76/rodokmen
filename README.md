# Rodokmeň

Rodinná aplikácia pre Android 10 a novší. Otvára rodokmene z programov Atavia 2 (`.atavia`, `.ancestry`)
a Ancestry 1 (`.rodz`, `.rodx`, `.rod`). Od verzie 0.2.0 vie aj zapisovať. Nie je to oficiálna verzia Atavie.

- `jadro/`: nezmenené jadro programu Atavia 2, verzia 2.1.26, commit `d99dc06c7cefe147366c320039b4471d14a4ffaa`,
  zdroj https://github.com/nethar/atavia, © Martin "Nethar" Doležal
- `app/`: vlastná vrstva medzi jadrom a obrazovkami
- `app/src/kniznica/hrob.rs`, `app/src/exif.rs`: hrob osoby a poloha z hlavičky fotky
- `app/src/kniznica/pramene.rs`, `app/src/kniznica/zluc.rs`: pramene a zápisy z nich, zlúčenie osoby zapísanej dvakrát
- `app/src/mapa.rs`: podklad mapy z OpenStreetMap podľa ich pravidiel (vlastný názov aplikácie, ukladanie, žiadne hromadné sťahovanie)
- `web/`: vlastné obrazovky, názvy udalostí v `popisy.js` sú prevzaté z Atavie
- `skusky/`: skúška obrazoviek v prehliadači
- `vzorky/`: skúšobný rodokmeň vymyslenej rodiny s kontrolnými číslami
- `.github/workflows/apk.yml`: skúšky a zostavenie APK, výsledok je v časti Releases

Pravidlá a rozhodnutia sú v `ZASADY_VYVOJA.md`. Skutočné rodokmene do repozitára nepatria.

Obrazovky a vrstva pre Android vznikli 27. 12. 2026, jadro Atavie je bez zmien.

Licencia: GPL-3.0-or-later, pozri `LICENSE`. Licencie knižníc, písiem a údajov sú v `web/licencie.txt`,
súbor zostavuje `nastroje/licencie.py`.
