'use strict';

// Minimal i18n: Italian and English. The launcher receives the whole
// dictionary over IPC, the main process uses t() for menus and dialogs.

const STRINGS = {
  it: {
    appSubtitle: 'Client desktop per Foundry Virtual Tabletop',
    unofficial: 'Progetto non ufficiale, non affiliato a Foundry Gaming LLC.',
    servers: 'Server',
    addServer: 'Aggiungi server',
    editServer: 'Modifica server',
    noServersTitle: 'Nessun server configurato',
    noServersText: 'Aggiungi l’indirizzo del tuo server Foundry (o quello del tuo GM) per iniziare.',
    connect: 'Connetti',
    edit: 'Modifica',
    delete: 'Elimina',
    clearData: 'Cancella dati e cookie',
    clearCache: 'Svuota cache',
    more: 'Altro',
    name: 'Nome',
    namePlaceholder: 'Es. Campagna del giovedì',
    url: 'Indirizzo del server',
    urlPlaceholder: 'https://foundry.esempio.it oppure http://192.168.1.10:30000',
    urlHint: 'Puoi incollare anche un link che finisce con /join o /game.',
    username: 'Utente Foundry',
    usernamePlaceholder: 'Nome del giocatore nel mondo (facoltativo)',
    password: 'Password',
    passwordPlaceholder: 'Lascia vuoto per non salvarla',
    passwordKeep: 'Password salvata: lascia vuoto per mantenerla',
    passwordClear: 'Rimuovi password salvata',
    showPassword: 'Mostra',
    hidePassword: 'Nascondi',
    autoLogin: 'Accesso automatico',
    autoLoginHint: 'Seleziona l’utente e invia la password nella schermata di accesso al mondo.',
    allowInvalidCert: 'Accetta certificati HTTPS non validi',
    allowInvalidCertHint: 'Solo per server tuoi con certificato autofirmato. Vale soltanto per questo host.',
    save: 'Salva',
    cancel: 'Annulla',
    close: 'Chiudi',
    confirmDelete: 'Eliminare il server “{name}”? Verranno cancellati anche i suoi dati salvati.',
    statusChecking: 'Verifica…',
    statusOffline: 'Non raggiungibile',
    statusOnline: 'Online',
    statusNoWorld: 'Nessun mondo attivo',
    statusPlayers: '{n} connessi',
    statusVersion: 'v{v}',
    refresh: 'Aggiorna stato',
    settings: 'Impostazioni',
    language: 'Lingua',
    languageAuto: 'Automatica',
    performance: 'Prestazioni e grafica',
    hardwareAcceleration: 'Accelerazione hardware',
    hardwareAccelerationHint: 'Fortemente consigliata: Foundry usa WebGL.',
    ignoreGpuBlocklist: 'Ignora la blocklist GPU di Chromium',
    ignoreGpuBlocklistHint: 'Utile su Linux quando la GPU viene disattivata per errore.',
    unlockFrameRate: 'Sblocca il limite di FPS',
    unlockFrameRateHint: 'Disattiva il V-Sync. Più fluido su monitor ad alta frequenza, più consumo.',
    forceX11: 'Forza X11 (XWayland)',
    forceX11Hint: 'Solo Linux. Prova se su Wayland hai problemi di rendering o di input.',
    behaviour: 'Comportamento',
    startFullscreen: 'Apri il gioco a schermo intero',
    autoConnectLast: 'All’avvio connettiti all’ultimo server usato',
    restartNeeded: 'Alcune modifiche richiedono il riavvio dell’app.',
    restartNow: 'Riavvia ora',
    saved: 'Salvato',
    deleted: 'Server eliminato',
    dataCleared: 'Dati cancellati',
    cacheCleared: 'Cache svuotata',
    weakStorage: 'Nessun portachiavi di sistema trovato: le password vengono salvate con una protezione debole.',
    noStorage: 'La cifratura di sistema non è disponibile: le password non possono essere salvate.',
    invalidUrl: 'Inserisci un indirizzo http:// o https:// valido.',
    requiredName: 'Il nome è obbligatorio.',
    shortcuts: 'Scorciatoie in gioco',
    shortcutsList: 'F1 menu del client · F5 ricarica · F11 schermo intero · Ctrl+Shift+L lista server',
    lastUsed: 'Ultimo accesso',
    // menu & dialogs
    menuClient: 'Client',
    menuServerList: 'Lista server',
    menuHome: 'Torna alla pagina iniziale del server',
    menuReload: 'Ricarica',
    menuHardReload: 'Ricarica ignorando la cache',
    menuFullscreen: 'Schermo intero',
    menuZoomIn: 'Ingrandisci',
    menuZoomOut: 'Riduci',
    menuZoomReset: 'Dimensione reale',
    menuDevTools: 'Strumenti per sviluppatori',
    menuClearCache: 'Svuota la cache di questo server e ricarica',
    menuLogout: 'Esci (cancella cookie di questo server)',
    menuAbout: 'Informazioni',
    menuQuit: 'Esci dall’applicazione',
    loadFailedTitle: 'Connessione non riuscita',
    loadFailedText: 'Impossibile raggiungere {url}\n\n{error}',
    retry: 'Riprova',
    backToList: 'Torna alla lista',
    aboutText: 'Versione {version}\nElectron {electron} · Chromium {chrome}\n\nClient non ufficiale per Foundry Virtual Tabletop.\nFoundry Virtual Tabletop è un marchio di Foundry Gaming LLC.'
  },
  en: {
    appSubtitle: 'Desktop client for Foundry Virtual Tabletop',
    unofficial: 'Unofficial project, not affiliated with Foundry Gaming LLC.',
    servers: 'Servers',
    addServer: 'Add server',
    editServer: 'Edit server',
    noServersTitle: 'No servers yet',
    noServersText: 'Add the address of your Foundry server (or your GM’s) to get started.',
    connect: 'Connect',
    edit: 'Edit',
    delete: 'Delete',
    clearData: 'Clear data and cookies',
    clearCache: 'Clear cache',
    more: 'More',
    name: 'Name',
    namePlaceholder: 'e.g. Thursday campaign',
    url: 'Server address',
    urlPlaceholder: 'https://foundry.example.com or http://192.168.1.10:30000',
    urlHint: 'Links ending in /join or /game work too.',
    username: 'Foundry user',
    usernamePlaceholder: 'Player name in the world (optional)',
    password: 'Password',
    passwordPlaceholder: 'Leave empty to not save it',
    passwordKeep: 'Password saved: leave empty to keep it',
    passwordClear: 'Remove saved password',
    showPassword: 'Show',
    hidePassword: 'Hide',
    autoLogin: 'Automatic login',
    autoLoginHint: 'Selects the user and submits the password on the world login screen.',
    allowInvalidCert: 'Accept invalid HTTPS certificates',
    allowInvalidCertHint: 'Only for your own servers with a self-signed certificate. Applies to this host only.',
    save: 'Save',
    cancel: 'Cancel',
    close: 'Close',
    confirmDelete: 'Delete server “{name}”? Its saved data will be removed too.',
    statusChecking: 'Checking…',
    statusOffline: 'Unreachable',
    statusOnline: 'Online',
    statusNoWorld: 'No active world',
    statusPlayers: '{n} online',
    statusVersion: 'v{v}',
    refresh: 'Refresh status',
    settings: 'Settings',
    language: 'Language',
    languageAuto: 'Automatic',
    performance: 'Performance and graphics',
    hardwareAcceleration: 'Hardware acceleration',
    hardwareAccelerationHint: 'Strongly recommended: Foundry uses WebGL.',
    ignoreGpuBlocklist: 'Ignore Chromium GPU blocklist',
    ignoreGpuBlocklistHint: 'Helps on Linux when the GPU is wrongly disabled.',
    unlockFrameRate: 'Unlock frame rate',
    unlockFrameRateHint: 'Disables V-Sync. Smoother on high refresh monitors, uses more power.',
    forceX11: 'Force X11 (XWayland)',
    forceX11Hint: 'Linux only. Try it if you get rendering or input issues on Wayland.',
    behaviour: 'Behaviour',
    startFullscreen: 'Open the game in fullscreen',
    autoConnectLast: 'Connect to the last used server on startup',
    restartNeeded: 'Some changes require restarting the app.',
    restartNow: 'Restart now',
    saved: 'Saved',
    deleted: 'Server deleted',
    dataCleared: 'Data cleared',
    cacheCleared: 'Cache cleared',
    weakStorage: 'No system keyring found: passwords are stored with weak protection.',
    noStorage: 'System encryption is not available: passwords cannot be saved.',
    invalidUrl: 'Enter a valid http:// or https:// address.',
    requiredName: 'Name is required.',
    shortcuts: 'In-game shortcuts',
    shortcutsList: 'F1 client menu · F5 reload · F11 fullscreen · Ctrl+Shift+L server list',
    lastUsed: 'Last used',
    menuClient: 'Client',
    menuServerList: 'Server list',
    menuHome: 'Go to server start page',
    menuReload: 'Reload',
    menuHardReload: 'Reload ignoring cache',
    menuFullscreen: 'Fullscreen',
    menuZoomIn: 'Zoom in',
    menuZoomOut: 'Zoom out',
    menuZoomReset: 'Actual size',
    menuDevTools: 'Developer tools',
    menuClearCache: 'Clear this server’s cache and reload',
    menuLogout: 'Log out (clear this server’s cookies)',
    menuAbout: 'About',
    menuQuit: 'Quit',
    loadFailedTitle: 'Connection failed',
    loadFailedText: 'Could not reach {url}\n\n{error}',
    retry: 'Retry',
    backToList: 'Back to list',
    aboutText: 'Version {version}\nElectron {electron} · Chromium {chrome}\n\nUnofficial client for Foundry Virtual Tabletop.\nFoundry Virtual Tabletop is a trademark of Foundry Gaming LLC.'
  }
};

let current = 'en';

function resolveLocale(pref, systemLocale) {
  if (pref && pref !== 'auto' && STRINGS[pref]) return pref;
  const sys = String(systemLocale || '').toLowerCase();
  return sys.startsWith('it') ? 'it' : 'en';
}

function setLocale(pref, systemLocale) {
  current = resolveLocale(pref, systemLocale);
  return current;
}

function getLocale() {
  return current;
}

function t(key, vars) {
  const dict = STRINGS[current] || STRINGS.en;
  let s = dict[key] ?? STRINGS.en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  }
  return s;
}

function dictionary() {
  return { ...STRINGS.en, ...STRINGS[current] };
}

module.exports = { setLocale, getLocale, t, dictionary, LOCALES: Object.keys(STRINGS) };
