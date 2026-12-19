'use strict';
/*
 * Stockage local d'Ecolerr (processus principal).
 *
 *  <dossier de données>/ecolerr-data.json        données courantes
 *  <dossier de données>/ecolerr-data.json.bak    version précédente (filet de sécurité)
 *  <dossier de données>/backups/*.ecolerr-backup sauvegardes datées (auto / manuelles)
 *
 * Écriture atomique (fichier temporaire + fsync + renommage) : une coupure de courant ou un
 * plantage pendant l'enregistrement ne peut pas laisser un fichier à moitié écrit.
 */
const fs = require('node:fs');
const path = require('node:path');
const Schema = require('../core/schema');

const DATA_FILE = 'ecolerr-data.json';
const BACKUP_EXT = '.ecolerr-backup';
const MAX_BACKUPS = 40;
const AUTO_BACKUP_EVERY_MS = 24 * 60 * 60 * 1000;
const BACKUP_FORMAT = 'ecolerr-backup';

function pad(n) {
  return String(n).padStart(2, '0');
}

function stamp(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Renommage tolérant aux verrous temporaires de Windows (antivirus, indexeur). */
function renameWithRetry(from, to) {
  let lastErr;
  for (let i = 0; i < 6; i++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (e) {
      lastErr = e;
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) break;
      sleepSync(60 * (i + 1));
    }
  }
  throw lastErr;
}

function writeFileAtomic(file, content) {
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, content);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  try {
    renameWithRetry(tmp, file);
  } catch (e) {
    try {
      fs.unlinkSync(tmp);
    } catch (_) {
      /* ignore */
    }
    throw e;
  }
}

class Store {
  /** @param {string} dir dossier de données (créé si besoin) */
  constructor(dir, appVersion) {
    this.dir = dir;
    this.appVersion = appVersion || '0.0.0';
    this.file = path.join(dir, DATA_FILE);
    this.backupDir = path.join(dir, 'backups');
    fs.mkdirSync(this.backupDir, { recursive: true });
  }

  /**
   * Charge les données. Ordre de repli : fichier courant → .bak → sauvegarde la plus récente.
   * @returns {{state:object, recovered:null|{from:string,reason:string}, fresh:boolean}}
   */
  load() {
    const candidates = [{ label: 'principal', file: this.file }, { label: 'copie précédente', file: this.file + '.bak' }];
    let firstError = null;
    let existed = false;
    for (const c of candidates) {
      if (!fs.existsSync(c.file)) continue;
      existed = true;
      try {
        const rawText = fs.readFileSync(c.file, 'utf8');
        const raw = JSON.parse(rawText);
        const state = Schema.normalizeState(raw);
        if (c.label === 'principal' && (!raw.version || raw.version < Schema.SCHEMA_VERSION)) this._backupBeforeMigration(rawText);
        if (c.label !== 'principal') {
          this._quarantine();
          this._persistRecovered(state);
          return { state, recovered: { from: c.label, reason: firstError || 'fichier principal illisible' }, fresh: false };
        }
        return { state, recovered: null, fresh: false };
      } catch (e) {
        firstError = firstError || e.userMessage || e.message;
      }
    }
    // Dernier recours : la sauvegarde la plus récente exploitable.
    for (const b of this.listBackups()) {
      try {
        const state = this.readBackupFile(path.join(this.backupDir, b.name));
        if (existed) this._quarantine();
        this._persistRecovered(state);
        return { state, recovered: { from: `sauvegarde ${b.name}`, reason: firstError || 'aucun fichier de données' }, fresh: false };
      } catch (_) {
        /* essayer la suivante */
      }
    }
    if (existed) this._quarantine();
    return { state: Schema.defaultState(), recovered: existed ? { from: 'aucune', reason: firstError } : null, fresh: true };
  }

  /** Copie brute des données d'une ancienne version avant leur conversion (le fichier d'origine n'est jamais perdu). */
  _backupBeforeMigration(rawText) {
    try {
      fs.mkdirSync(this.backupDir, { recursive: true });
      writeFileAtomic(path.join(this.backupDir, `sauvegarde-${stamp(new Date())}-avant-mise-a-jour${BACKUP_EXT}`), rawText);
    } catch (_) {
      /* la conversion reste possible ; le fichier .bak conserve aussi l'ancienne version */
    }
  }

  /** Réécrit un fichier principal sain après une récupération (évite de la répéter à chaque lancement). */
  _persistRecovered(state) {
    try {
      writeFileAtomic(this.file, JSON.stringify(state));
    } catch (_) {
      /* la récupération reste valable en mémoire ; la prochaine sauvegarde réessaiera */
    }
  }

  /** Conserve un fichier corrompu sous un autre nom pour analyse, sans jamais l'écraser. */
  _quarantine() {
    if (!fs.existsSync(this.file)) return;
    try {
      renameWithRetry(this.file, path.join(this.dir, `ecolerr-data.corrompu-${stamp(new Date())}.json`));
    } catch (_) {
      /* ignore */
    }
  }

  /** Valide puis enregistre. Retourne l'état normalisé. */
  save(rawState) {
    const state = Schema.normalizeState(rawState);
    state.meta.updatedAt = new Date().toISOString();
    const json = JSON.stringify(state);
    if (fs.existsSync(this.file)) {
      try {
        fs.copyFileSync(this.file, this.file + '.bak');
      } catch (_) {
        /* la copie de sécurité est un confort, pas une obligation */
      }
    }
    writeFileAtomic(this.file, json);
    return state;
  }

  // ---------- Sauvegardes ----------

  _wrap(state) {
    return JSON.stringify({ format: BACKUP_FORMAT, appVersion: this.appVersion, exportedAt: new Date().toISOString(), state });
  }

  /** Crée une sauvegarde datée dans le dossier backups. */
  createBackup(state, reason) {
    const name = `sauvegarde-${stamp(new Date())}-${reason || 'manuelle'}${BACKUP_EXT}`;
    writeFileAtomic(path.join(this.backupDir, name), this._wrap(state));
    this._rotate();
    return name;
  }

  /** Écrit une sauvegarde à un emplacement choisi par l'utilisateur. */
  exportBackupTo(file, state) {
    writeFileAtomic(file, this._wrap(state));
  }

  /** Sauvegarde automatique (au plus une par 24 h), uniquement s'il y a des données. */
  autoBackupIfDue(state) {
    if (!Schema.hasData(state)) return null;
    const last = this.listBackups().find((b) => b.reason === 'auto');
    if (last && Date.now() - last.mtimeMs < AUTO_BACKUP_EVERY_MS) return null;
    return this.createBackup(state, 'auto');
  }

  listBackups() {
    let names = [];
    try {
      names = fs.readdirSync(this.backupDir).filter((n) => n.endsWith(BACKUP_EXT));
    } catch (_) {
      return [];
    }
    return names
      .map((name) => {
        const st = fs.statSync(path.join(this.backupDir, name));
        const m = /-(auto|manuelle|avant-restauration|avant-import)\.ecolerr-backup$/.exec(name);
        return { name, size: st.size, mtimeMs: st.mtimeMs, reason: m ? m[1] : 'manuelle' };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs || (a.name < b.name ? 1 : -1));
  }

  _rotate() {
    const all = this.listBackups();
    for (const b of all.slice(MAX_BACKUPS)) {
      try {
        fs.unlinkSync(path.join(this.backupDir, b.name));
      } catch (_) {
        /* ignore */
      }
    }
  }

  /** Lit un fichier de sauvegarde (enveloppe Ecolerr ou fichier de données brut) et le valide. */
  readBackupFile(file) {
    let raw;
    try {
      raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (_) {
      const e = new Error('Ce fichier n\'est pas une sauvegarde Ecolerr valide.');
      e.userMessage = e.message;
      throw e;
    }
    const payload = raw && raw.format === BACKUP_FORMAT ? raw.state : raw;
    return Schema.normalizeState(payload);
  }

  /** Remplace les données courantes par celles d'une sauvegarde (une sauvegarde de sécurité est faite avant). */
  restore(currentState, file) {
    const restored = this.readBackupFile(file); // valide avant de toucher à quoi que ce soit
    if (currentState && Schema.hasData(currentState)) {
      this.createBackup(currentState, 'avant-restauration');
    }
    return this.save(restored);
  }
}

module.exports = { Store, writeFileAtomic, BACKUP_EXT, MAX_BACKUPS, DATA_FILE };
