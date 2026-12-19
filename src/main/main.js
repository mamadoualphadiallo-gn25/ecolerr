'use strict';
/*
 * Ecolerr — processus principal Electron.
 * Fenêtre, écran de démarrage, menu, stockage, sauvegardes, import/export, impression PDF.
 */
const { app, BrowserWindow, Menu, ipcMain, dialog, shell, nativeTheme, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { Store } = require('./store');
const Logger = require('./logger');

const SMOKE = process.argv.includes('--smoke-test') || process.env.ECOLERR_SMOKE === '1';
const RELEASES_URL = 'https://github.com/mamadoualphadiallo-gn25/ecolerr/releases';
const MIN_SPLASH_MS = SMOKE ? 0 : 1100;

app.setAppUserModelId('com.ecolerr.desktop');
if (process.env.ECOLERR_USER_DATA) app.setPath('userData', process.env.ECOLERR_USER_DATA);

let log = console;
let store = null;
let current = null; // dernier état enregistré (source de vérité du processus principal)
let startup = { recovered: null, fresh: true };
let mainWindow = null;
let splash = null;
let flushed = false; // l'interface a vidé son tampon : la fermeture est autorisée
let closing = false; // une demande de vidage est en cours

// ------------------------------------------------------------------ verrou d'instance
if (!SMOKE && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.whenReady().then(boot).catch(fatal);
}

function fatal(err) {
  try {
    log.error('Erreur fatale au démarrage', err);
  } catch (_) {
    /* ignore */
  }
  dialog.showErrorBox('Ecolerr ne peut pas démarrer', `${err && err.message ? err.message : err}\n\nConsultez le journal : ${path.join(app.getPath('userData'), 'logs', 'main.log')}`);
  app.exit(1);
}

process.on('uncaughtException', (e) => {
  try {
    log.error('uncaughtException', e);
  } catch (_) {
    /* ignore */
  }
});
process.on('unhandledRejection', (e) => {
  try {
    log.error('unhandledRejection', e);
  } catch (_) {
    /* ignore */
  }
});

// ------------------------------------------------------------------ démarrage
async function boot() {
  log = Logger.create(path.join(app.getPath('userData'), 'logs'));
  log.info(`Ecolerr ${app.getVersion()} — Electron ${process.versions.electron}, Chromium ${process.versions.chrome}, Node ${process.versions.node}, ${process.platform} ${process.arch}`);

  hardenSession();
  store = new Store(app.getPath('userData'), app.getVersion());
  const loaded = store.load();
  current = loaded.state;
  startup = { recovered: loaded.recovered, fresh: loaded.fresh };
  if (loaded.recovered) log.warn('Données récupérées', loaded.recovered);
  try {
    const b = store.autoBackupIfDue(current);
    if (b) log.info('Sauvegarde automatique', b);
  } catch (e) {
    log.warn('Sauvegarde automatique impossible', e);
  }
  nativeTheme.themeSource = current.ui.theme;

  registerIpc();
  Menu.setApplicationMenu(buildMenu());
  if (!SMOKE) createSplash();
  createMainWindow();

  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => {
    try {
      if (current && store) store.autoBackupIfDue(current);
    } catch (e) {
      log.warn('Sauvegarde de fermeture impossible', e);
    }
  });
}

/** Aucune permission web, aucune navigation, aucune fenêtre externe : l'application est 100 % locale. */
function hardenSession() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  app.on('web-contents-created', (_e, contents) => {
    contents.on('will-navigate', (ev) => ev.preventDefault());
    contents.setWindowOpenHandler(({ url }) => {
      openExternalSafe(url);
      return { action: 'deny' };
    });
  });
}

function openExternalSafe(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' && ['github.com', 'www.github.com'].includes(u.hostname)) shell.openExternal(url);
  } catch (_) {
    /* URL invalide : ignorée */
  }
}

// ------------------------------------------------------------------ fenêtres
function windowStateFile() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowState() {
  try {
    const s = JSON.parse(fs.readFileSync(windowStateFile(), 'utf8'));
    if (s && Number.isFinite(s.width) && Number.isFinite(s.height)) return s;
  } catch (_) {
    /* première ouverture */
  }
  return { width: 1360, height: 860 };
}

function saveWindowState(win) {
  try {
    const b = win.getNormalBounds();
    fs.writeFileSync(windowStateFile(), JSON.stringify({ ...b, maximized: win.isMaximized() }));
  } catch (_) {
    /* non critique */
  }
}

function createSplash() {
  splash = new BrowserWindow({
    width: 520,
    height: 320,
    frame: false,
    resizable: false,
    movable: true,
    show: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    center: true,
    backgroundColor: '#17273f',
    icon: path.join(__dirname, '../renderer/assets/logo.png'),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  splash.once('ready-to-show', () => splash && splash.show());
  splash.loadFile(path.join(__dirname, '../renderer/splash.html'), { query: { v: app.getVersion() } });
  splash.on('closed', () => (splash = null));
}

function createMainWindow() {
  const ws = loadWindowState();
  const shownAt = Date.now();
  mainWindow = new BrowserWindow({
    width: ws.width,
    height: ws.height,
    x: ws.x,
    y: ws.y,
    minWidth: 1000,
    minHeight: 660,
    show: false,
    title: 'Ecolerr',
    icon: path.join(__dirname, '../renderer/assets/logo.png'),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#12161d' : '#f3f0e8',
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: !SMOKE,
      devTools: !app.isPackaged,
    },
  });
  if (ws.maximized) mainWindow.maximize();

  const reveal = () => {
    const wait = Math.max(0, MIN_SPLASH_MS - (Date.now() - shownAt));
    setTimeout(() => {
      if (!mainWindow) return;
      if (!SMOKE) mainWindow.show();
      if (splash) splash.close();
    }, wait);
  };
  mainWindow.once('ready-to-show', reveal);

  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    log.error('Le moteur d\'affichage s\'est arrêté', details);
    if (SMOKE) return app.exit(1);
    const r = dialog.showMessageBoxSync(mainWindow, {
      type: 'error',
      title: 'Ecolerr',
      message: 'L\'affichage a rencontré un problème.',
      detail: 'Vos données sont enregistrées. Ecolerr va se recharger.',
      buttons: ['Recharger', 'Quitter'],
    });
    if (r === 0) mainWindow.reload();
    else app.quit();
  });
  mainWindow.webContents.on('did-fail-load', (_e, code, desc) => {
    log.error('Échec de chargement de l\'interface', { code, desc });
    if (SMOKE) app.exit(1);
  });

  // Enregistrement garanti avant fermeture : on demande à l'interface de vider son tampon.
  mainWindow.on('close', (e) => {
    if (flushed || SMOKE) {
      saveWindowState(mainWindow);
      return;
    }
    e.preventDefault();
    if (closing) return; // demande déjà en cours (double clic sur la croix)
    closing = true;
    mainWindow.webContents.send('app:flush');
    setTimeout(() => {
      flushed = true; // délai de grâce dépassé : on ne bloque jamais la fermeture
      if (mainWindow) mainWindow.close();
    }, 4000);
  });
  mainWindow.on('closed', () => (mainWindow = null));

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  if (SMOKE) {
    mainWindow.webContents.once('did-finish-load', () => {
      require('./selftest')
        .run({ win: mainWindow, app, log, excel: require('./excel'), Store })
        .then((r) => finishSmoke(r))
        .catch((e) => finishSmoke({ ok: false, error: String((e && e.stack) || e) }));
    });
  }
}

function finishSmoke(result) {
  const out = process.env.ECOLERR_SMOKE_OUT;
  const text = JSON.stringify(result, null, 2);
  try {
    if (out) fs.writeFileSync(out, text);
    else process.stdout.write(text + '\n');
  } catch (_) {
    /* ignore */
  }
  log.info('Auto-test', result);
  app.exit(result.ok ? 0 : 1);
}

// ------------------------------------------------------------------ IPC
function trusted(e) {
  const url = (e.senderFrame && e.senderFrame.url) || '';
  return url.startsWith('file://');
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (e, ...args) => {
    if (!trusted(e)) {
      log.warn('IPC refusé (source non fiable)', channel);
      return { ok: false, error: 'Source non autorisée.' };
    }
    try {
      return await fn(e, ...args);
    } catch (err) {
      log.error(`IPC ${channel}`, err);
      return { ok: false, error: err.userMessage || humanError(err) };
    }
  });
}

function humanError(err) {
  const c = err && err.code;
  if (c === 'ENOSPC') return 'Le disque est plein : libérez de l\'espace puis réessayez.';
  if (c === 'EACCES' || c === 'EPERM') return 'Accès refusé : le dossier ou le fichier est protégé ou ouvert dans un autre programme.';
  if (c === 'EBUSY') return 'Le fichier est utilisé par un autre programme (fermez-le puis réessayez).';
  if (c === 'ENOENT') return 'Fichier ou dossier introuvable.';
  return `Opération impossible : ${(err && err.message) || err}`;
}

function sanitizeFileName(name, fallback) {
  const cleaned = String(name || '')
    .replace(/[^\p{L}\p{N} ._-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

function winOf(e) {
  return BrowserWindow.fromWebContents(e.sender) || mainWindow;
}

function registerIpc() {
  handle('app:info', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: `${process.platform} ${process.arch}`,
    dataDir: app.getPath('userData'),
    packaged: app.isPackaged,
  }));

  handle('state:load', () => ({ ok: true, state: current, recovered: startup.recovered, fresh: startup.fresh, version: app.getVersion() }));

  handle('state:save', (_e, raw) => {
    current = store.save(raw);
    return { ok: true, updatedAt: current.meta.updatedAt };
  });

  handle('state:replace', (_e, raw, reason) => {
    const next = require('../core/schema').normalizeState(raw);
    if (require('../core/schema').hasData(current)) store.createBackup(current, reason === 'import' ? 'avant-import' : 'avant-restauration');
    current = store.save(next);
    return { ok: true, state: current };
  });

  handle('theme:set', (_e, theme) => {
    if (['system', 'light', 'dark'].includes(theme)) nativeTheme.themeSource = theme;
    return { ok: true };
  });

  // ---- sauvegardes
  handle('backup:list', () => ({
    ok: true,
    backups: store.listBackups().map((b) => ({ name: b.name, size: b.size, date: new Date(b.mtimeMs).toISOString(), reason: b.reason })),
    dir: store.backupDir,
  }));

  handle('backup:create', () => ({ ok: true, name: store.createBackup(current, 'manuelle') }));

  handle('backup:export', async (e) => {
    const stamp = new Date().toISOString().slice(0, 10);
    const r = await dialog.showSaveDialog(winOf(e), {
      title: 'Exporter une sauvegarde',
      defaultPath: path.join(app.getPath('documents'), `Ecolerr-sauvegarde-${stamp}.ecolerr-backup`),
      filters: [{ name: 'Sauvegarde Ecolerr', extensions: ['ecolerr-backup'] }],
    });
    if (r.canceled || !r.filePath) return { ok: true, canceled: true };
    store.exportBackupTo(r.filePath, current);
    return { ok: true, file: r.filePath };
  });

  handle('backup:restore', (_e, name) => {
    const file = path.join(store.backupDir, path.basename(String(name)));
    current = store.restore(current, file);
    return { ok: true, state: current };
  });

  handle('backup:restore-file', async (e) => {
    const r = await dialog.showOpenDialog(winOf(e), {
      title: 'Restaurer une sauvegarde',
      properties: ['openFile'],
      filters: [{ name: 'Sauvegarde Ecolerr', extensions: ['ecolerr-backup', 'json'] }],
    });
    if (r.canceled || !r.filePaths[0]) return { ok: true, canceled: true };
    current = store.restore(current, r.filePaths[0]);
    return { ok: true, state: current, file: path.basename(r.filePaths[0]) };
  });

  // ---- Excel
  handle('excel:import-pick', async (e) => {
    const r = await dialog.showOpenDialog(winOf(e), {
      title: 'Importer un classeur Excel',
      properties: ['openFile'],
      filters: [{ name: 'Classeur Excel', extensions: ['xlsx', 'xlsm'] }],
    });
    if (r.canceled || !r.filePaths[0]) return { ok: true, canceled: true };
    const { data, report } = await require('./excel').importWorkbook(r.filePaths[0]);
    return { ok: true, data, report, file: path.basename(r.filePaths[0]) };
  });

  handle('excel:export', async (e, opts) => {
    const o = opts || {};
    const cs = require('../core/engine').classState(current, String(o.classId || ''));
    if (!cs) return { ok: false, error: 'Classe introuvable : créez ou choisissez une classe.' };
    const base = sanitizeFileName(`Ecolerr ${cs.settings.classe} ${cs.settings.year}`, 'Ecolerr-resultats');
    const r = await dialog.showSaveDialog(winOf(e), {
      title: 'Exporter la classe vers Excel',
      defaultPath: path.join(app.getPath('documents'), `${base}.xlsx`),
      filters: [{ name: 'Classeur Excel', extensions: ['xlsx'] }],
    });
    if (r.canceled || !r.filePath) return { ok: true, canceled: true };
    await require('./excel').exportWorkbook(cs, r.filePath, String(o.period || 'final'));
    return { ok: true, file: r.filePath };
  });

  handle('excel:export-school', async (e, opts) => {
    const format = opts && opts.format === 'json' ? 'json' : 'xlsx';
    const school = current.settings.school;
    const base = sanitizeFileName(`Ecolerr base ${school || 'ecole'} ${current.settings.year}`, 'Ecolerr-base');
    const r = await dialog.showSaveDialog(winOf(e), {
      title: "Exporter toute l'école",
      defaultPath: path.join(app.getPath('documents'), `${base}.${format}`),
      filters: format === 'json' ? [{ name: 'Fichier JSON', extensions: ['json'] }] : [{ name: 'Classeur Excel', extensions: ['xlsx'] }],
    });
    if (r.canceled || !r.filePath) return { ok: true, canceled: true };
    const ex = require('./excel');
    const counts = format === 'json' ? ex.exportSchoolJson(current, r.filePath) : await ex.exportSchoolWorkbook(current, r.filePath);
    return { ok: true, file: r.filePath, counts };
  });

  // ---- impression / PDF
  handle('print:pdf', async (e, opts) => {
    const o = opts || {};
    const win = winOf(e);
    const r = await dialog.showSaveDialog(win, {
      title: 'Enregistrer en PDF',
      defaultPath: path.join(app.getPath('documents'), `${sanitizeFileName(o.title, 'Ecolerr')}.pdf`),
      filters: [{ name: 'Document PDF', extensions: ['pdf'] }],
    });
    if (r.canceled || !r.filePath) return { ok: true, canceled: true };
    const buf = await win.webContents.printToPDF({
      pageSize: 'A4',
      landscape: !!o.landscape,
      printBackground: true,
      preferCSSPageSize: !!o.bulletin, // les bulletins imposent leur propre page A4 sans marge
      margins: { marginType: o.bulletin ? 'none' : 'default' },
    });
    fs.writeFileSync(r.filePath, buf);
    return { ok: true, file: r.filePath };
  });

  handle('print:dialog', (e, opts) =>
    new Promise((resolve) => {
      const o = opts || {};
      winOf(e).webContents.print(
        { silent: false, printBackground: true, pageSize: 'A4', landscape: !!o.landscape, margins: { marginType: o.bulletin ? 'none' : 'default' } },
        (success, reason) => resolve(success ? { ok: true } : reason === 'cancelled' || reason === 'Print job canceled' ? { ok: true, canceled: true } : { ok: false, error: 'Impression impossible : ' + reason })
      );
    })
  );

  // ---- système
  handle('shell:open-data-dir', async () => {
    const err = await shell.openPath(app.getPath('userData'));
    return err ? { ok: false, error: err } : { ok: true };
  });
  handle('shell:open-backup-dir', async () => {
    const err = await shell.openPath(store.backupDir);
    return err ? { ok: false, error: err } : { ok: true };
  });
  handle('shell:open-logs', async () => {
    const err = await shell.openPath(path.join(app.getPath('userData'), 'logs'));
    return err ? { ok: false, error: err } : { ok: true };
  });
  handle('shell:open-releases', () => {
    shell.openExternal(RELEASES_URL);
    return { ok: true };
  });

  // La fermeture est autorisée une fois que l'interface a vidé son tampon.
  ipcMain.on('app:flush-done', (e) => {
    if (!trusted(e)) return;
    flushed = true;
    if (mainWindow) mainWindow.close();
  });
}

// ------------------------------------------------------------------ menu
function send(action) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('menu:action', action);
}

function buildMenu() {
  const nav = (label, action, n) => ({ label, accelerator: `CmdOrCtrl+${n}`, click: () => send(action) });
  const template = [
    {
      label: '&Fichier',
      submenu: [
        { label: 'Importer un classeur Excel…', accelerator: 'CmdOrCtrl+O', click: () => send('import-excel') },
        { label: 'Exporter la classe vers Excel…', accelerator: 'CmdOrCtrl+E', click: () => send('export-excel') },
        { label: "Exporter toute l'école (base de données) — Excel…", click: () => send('export-school-xlsx') },
        { label: "Exporter toute l'école (base de données) — JSON…", click: () => send('export-school-json') },
        { type: 'separator' },
        { label: 'Enregistrer en PDF…', accelerator: 'CmdOrCtrl+P', click: () => send('print-pdf') },
        { type: 'separator' },
        { label: 'Créer une sauvegarde maintenant', accelerator: 'CmdOrCtrl+S', click: () => send('backup-now') },
        { label: 'Sauvegardes et restauration…', click: () => send('goto:data') },
        { label: 'Ouvrir le dossier des données', click: () => shell.openPath(app.getPath('userData')) },
        { type: 'separator' },
        { label: 'Quitter', role: 'quit' },
      ],
    },
    {
      label: '&Aller à',
      submenu: [
        nav('Tableau de bord', 'goto:dashboard', 1),
        nav('Élèves', 'goto:students', 2),
        nav('Saisie des notes', 'goto:grades', 3),
        nav('Résultats', 'goto:results', 4),
        nav('Classement', 'goto:ranking', 5),
        nav('Fiche élève', 'goto:card', 6),
        nav('Bulletins de notes', 'goto:bulletins', 7),
        nav('Paramètres', 'goto:settings', 8),
      ],
    },
    {
      label: '&Affichage',
      submenu: [
        { label: 'Thème clair', click: () => send('theme:light') },
        { label: 'Thème sombre', click: () => send('theme:dark') },
        { label: 'Thème du système', click: () => send('theme:system') },
        { type: 'separator' },
        { role: 'zoomIn', label: 'Agrandir', accelerator: 'CmdOrCtrl+Plus' },
        { role: 'zoomOut', label: 'Réduire', accelerator: 'CmdOrCtrl+-' },
        { role: 'resetZoom', label: 'Taille normale', accelerator: 'CmdOrCtrl+0' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Plein écran' },
        ...(app.isPackaged ? [] : [{ type: 'separator' }, { role: 'toggleDevTools', label: 'Outils de développement' }]),
      ],
    },
    {
      label: '&Aide',
      submenu: [
        { label: 'Guide d\'utilisation', accelerator: 'F1', click: () => send('goto:help') },
        { label: 'Rechercher une mise à jour', click: () => shell.openExternal(RELEASES_URL) },
        { label: 'Ouvrir le dossier des journaux', click: () => shell.openPath(path.join(app.getPath('userData'), 'logs')) },
        { type: 'separator' },
        {
          label: 'À propos d\'Ecolerr',
          click: () =>
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'À propos d\'Ecolerr',
              message: `Ecolerr ${app.getVersion()}`,
              detail: `Gestion scolaire : élèves, notes, trimestres, classements et fiches de résultats.\n\nElectron ${process.versions.electron} · Chromium ${process.versions.chrome} · Node ${process.versions.node}\nDonnées : ${app.getPath('userData')}`,
              buttons: ['Fermer'],
            }),
        },
      ],
    },
  ];
  return Menu.buildFromTemplate(template);
}
