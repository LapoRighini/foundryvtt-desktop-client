# FVTT Desktop Client

Client desktop **non ufficiale** per collegarsi ai server [Foundry Virtual Tabletop](https://foundryvtt.com), per **Linux (Arch, Debian/Ubuntu)** e **Windows**.

Il server Foundry lo ospita il GM (applicazione ufficiale, server dedicato, The Forge…): questo client serve ai giocatori e al GM per entrare nel mondo da un'app dedicata invece che da una scheda del browser.

> Progetto indipendente, non affiliato a Foundry Gaming LLC. "Foundry Virtual Tabletop" è un marchio dei rispettivi proprietari. Per usare Foundry serve comunque una licenza valida (quella del GM).

![Launcher](docs/launcher.png)

## Funzioni

- **Elenco server** con stato in tempo reale (online, mondo attivo, sistema di gioco, versione di Foundry, giocatori connessi) letto da `/api/status`.
- **Accesso automatico**: seleziona l'utente e invia la password nella schermata `/join`. Le password sono cifrate con il portachiavi di sistema (DPAPI su Windows, Secret Service/GNOME Keyring/KWallet su Linux) e passate solo alla pagina di quel server.
- **Sessione separata per ogni server**: cookie, cache e dati non si mescolano, quindi puoi avere più profili anche sullo stesso host.
- Finestre di gioco dedicate, schermo intero, zoom, pop-out di schede e diari (anche con il modulo PopOut!) dentro l'app; i link esterni si aprono nel browser.
- Permessi già pronti per **chat audio/video** (microfono e webcam), appunti, notifiche e pointer lock, concessi solo al server configurato.
- **Impostazioni grafiche**: accelerazione hardware, blocklist GPU di Chromium ignorata (utile su Linux), FPS sbloccati, forzatura di X11 su Wayland.
- Musica e suoni partono subito, senza il clic iniziale richiesto dai browser.
- Certificati autofirmati accettabili per singolo server (opzione esplicita, valida solo per quell'host).
- Interfaccia in **italiano** e inglese.

## Installazione

Scarica i pacchetti dalla pagina [Releases](../../releases).

| Sistema | File | Comando |
|---|---|---|
| Arch / Manjaro / EndeavourOS | `fvtt-desktop-client-<versione>-x86_64.pacman` | `sudo pacman -U fvtt-desktop-client-*.pacman` |
| Debian / Ubuntu / Mint / Pop!_OS | `fvtt-desktop-client_<versione>_amd64.deb` | `sudo apt install ./fvtt-desktop-client_*_amd64.deb` |
| Qualsiasi Linux | `fvtt-desktop-client-<versione>-x86_64.AppImage` | `chmod +x *.AppImage && ./fvtt-desktop-client-*.AppImage` |
| Windows 10/11 (installer) | `fvtt-desktop-client-<versione>-setup-x64.exe` | doppio clic |
| Windows (senza installazione) | `fvtt-desktop-client-<versione>-portable-x64.exe` | doppio clic |

Note:

- **Windows SmartScreen**: l'eseguibile non è firmato, quindi Windows può mostrare "PC protetto da Windows". Clicca *Ulteriori informazioni → Esegui comunque*.
- **AppImage su Ubuntu 24.04+**: AppArmor blocca la sandbox di Chromium per le AppImage. Usa il `.deb` (installa il profilo AppArmor) oppure avvia con `--no-sandbox`.
- **Arch, AUR**: in `packaging/aur/` c'è un `PKGBUILD` (`fvtt-desktop-client-bin`) che usa il tarball della release: `cd packaging/aur && makepkg -si`. Funziona quando il repository è pubblico.
- Su Linux senza portachiavi (i3, Sway, Hyprland…) le password vengono salvate con una protezione debole e l'app lo segnala. Installa `gnome-keyring` o `kwallet` per una cifratura vera.

## Uso

1. **Aggiungi server** e incolla l'indirizzo che ti ha dato il GM, per esempio `https://foundry.miodominio.it` o `http://192.168.1.10:30000`. Vanno bene anche i link che finiscono con `/join`.
2. Facoltativo: inserisci il nome utente del mondo e la password per l'accesso automatico.
3. **Connetti** (o doppio clic sulla scheda, o Invio).

Scorciatoie nella finestra di gioco:

| Tasto | Azione |
|---|---|
| `F1` | Menu del client (lista server, cache, logout, informazioni…) |
| `F5` / `Shift+F5` | Ricarica / ricarica ignorando la cache |
| `F11` | Schermo intero |
| `Ctrl+Shift+L` | Torna alla lista server |
| `Ctrl +` / `Ctrl -` / `Ctrl 0` | Zoom |
| `F12` | Strumenti per sviluppatori |

Da riga di comando puoi aprire direttamente un server, utile per una scorciatoia sul desktop:

```bash
fvtt-desktop-client --server "Campagna del giovedì"
```

Configurazione e dati: `~/.config/FVTT Desktop Client/` su Linux, `%APPDATA%\FVTT Desktop Client\` su Windows.

## Compilare dai sorgenti

Serve Node.js 22.12 o successivo.

```bash
npm ci
npm start              # avvia in sviluppo
npm run check          # controlli di sintassi e test delle funzioni pure
npm run dist:linux     # AppImage, deb, pacman, tar.gz in dist/
npm run dist:win       # installer NSIS e versione portable in dist/
```

- Il pacchetto `pacman` richiede `bsdtar` (`libarchive-tools` su Debian/Ubuntu, già presente su Arch).
- Per compilare la versione Windows da Linux serve Wine (anche a 32 bit per l'installer NSIS). È più semplice lasciarlo fare a GitHub Actions.
- Le icone si rigenerano da `build/icon.svg` con `npm run icons` (servono `rsvg-convert` e ImageMagick).

## Rilasci automatici

Il workflow `.github/workflows/build.yml` compila Linux e Windows a ogni push e pull request e allega i pacchetti agli artifact dell'esecuzione. Per pubblicare una release:

```bash
npm version 1.1.0      # aggiorna package.json e crea il tag v1.1.0
git push --follow-tags
```

Il tag `v*` crea la release su GitHub con tutti i pacchetti e il file `SHA256SUMS.txt`.

## Struttura

```
src/main/        processo principale: finestre, sessioni, IPC, impostazioni
src/preload/     bridge sicuri per launcher e finestra di gioco (accesso automatico)
src/renderer/    interfaccia del launcher (HTML/CSS/JS senza dipendenze)
build/           icone e risorse di packaging
packaging/aur/   PKGBUILD per l'AUR
scripts/         controlli e generazione icone
```

Sicurezza: tutte le finestre usano `contextIsolation`, `sandbox` e niente `nodeIntegration`; le credenziali arrivano solo al mondo isolato del preload e solo se l'origine della pagina coincide con quella del server salvato.

## Licenza

[MIT](LICENSE)
