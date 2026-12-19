'use strict';
/* Pont sécurisé entre l'interface et le processus principal : seules ces fonctions sont exposées. */
const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('ecolerr', {
  info: () => invoke('app:info'),
  loadState: () => invoke('state:load'),
  saveState: (state) => invoke('state:save', state),
  replaceState: (state, reason) => invoke('state:replace', state, reason),
  setTheme: (theme) => invoke('theme:set', theme),

  listBackups: () => invoke('backup:list'),
  createBackup: () => invoke('backup:create'),
  exportBackup: () => invoke('backup:export'),
  restoreBackup: (name) => invoke('backup:restore', name),
  restoreBackupFile: () => invoke('backup:restore-file'),

  pickExcelImport: () => invoke('excel:import-pick'),
  exportExcel: (opts) => invoke('excel:export', opts),
  exportSchool: (opts) => invoke('excel:export-school', opts),

  printPdf: (opts) => invoke('print:pdf', opts),
  printDialog: (opts) => invoke('print:dialog', opts),

  openDataDir: () => invoke('shell:open-data-dir'),
  openBackupDir: () => invoke('shell:open-backup-dir'),
  openLogs: () => invoke('shell:open-logs'),
  openReleases: () => invoke('shell:open-releases'),

  onMenu: (cb) => ipcRenderer.on('menu:action', (_e, action) => cb(String(action))),
  onFlush: (cb) => ipcRenderer.on('app:flush', () => cb()),
  flushDone: () => ipcRenderer.send('app:flush-done'),
});
