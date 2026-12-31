'use strict';
/* Journal fichier minimaliste avec rotation (1 Mo, 3 fichiers). Aucune donnée d'élève n'y est écrite. */
const fs = require('node:fs');
const path = require('node:path');

const MAX_BYTES = 1024 * 1024;
const KEEP = 3;

function create(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (_) {
    /* journal désactivé si le dossier est inaccessible */
  }
  const file = path.join(dir, 'main.log');

  function rotate() {
    try {
      if (fs.statSync(file).size < MAX_BYTES) return;
      for (let i = KEEP - 1; i >= 1; i--) {
        const from = `${file}.${i}`;
        if (fs.existsSync(from)) fs.renameSync(from, `${file}.${i + 1}`);
      }
      fs.renameSync(file, `${file}.1`);
    } catch (_) {
      /* pas de fichier ou rotation impossible : ignoré */
    }
  }

  function fmt(x) {
    if (x instanceof Error) return x.stack || x.message;
    if (typeof x === 'object' && x !== null) {
      try {
        return JSON.stringify(x);
      } catch (_) {
        return String(x);
      }
    }
    return String(x);
  }

  function write(level, args) {
    const line = `${new Date().toISOString()} [${level}] ${args.map(fmt).join(' ')}\n`;
    try {
      rotate();
      fs.appendFileSync(file, line);
    } catch (_) {
      /* ignore */
    }
    if (!process.env.ECOLERR_QUIET) (level === 'ERROR' ? console.error : console.log)(line.trimEnd());
  }

  return {
    file,
    info: (...a) => write('INFO', a),
    warn: (...a) => write('WARN', a),
    error: (...a) => write('ERROR', a),
  };
}

module.exports = { create };
