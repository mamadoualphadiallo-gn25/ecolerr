'use strict';
/*
 * Lecture tolérante des informations d'élèves venant d'Excel : reconnaissance des titres de
 * colonnes (synonymes, accents, majuscules) et des dates saisies « à la française ».
 * Module pur (aucun accès disque) : testé sans Excel.
 */

function norm(s) {
  return String(s === null || s === undefined ? '' : s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Champs d'un élève dans l'ordre où on les teste (le plus précis d'abord). */
const FIELD_RULES = [
  ['lieu', /^lieu|^ne\(?e?\)? a\b|^ne a\b/],
  ['naissance', /naiss|^ne\(?e?\)? le\b|^ne le\b|^date n/],
  ['tel', /^tel|telephone|contact|phone|portable|whatsapp/],
  ['parent', /parent|tuteur|^pere|^mere|responsable/],
  ['obs', /observ|remarque|comment/],
  ['sexe', /^sexe|^genre/],
  ['matricule', /matricul|^mat$|^n° ?mat/],
  ['prenom', /^prenom/],
  ['nom', /^nom/],
];

/** Renvoie le champ correspondant à un titre de colonne, ou null. */
function fieldForHeader(header) {
  const h = norm(header);
  if (!h) return null;
  if (/^nom complet/.test(h)) return null; // colonne technique de l'ancien classeur
  for (const [field, re] of FIELD_RULES) if (re.test(h)) return field;
  return null;
}

/** Associe chaque champ à sa colonne (la première rencontrée). `cells` = tableau de titres, index 0 = colonne 1. */
function mapHeaders(cells) {
  const cols = {};
  cells.forEach((v, i) => {
    const f = fieldForHeader(v);
    if (f && !cols[f]) cols[f] = i + 1;
  });
  return cols;
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function validYmd(y, m, d) {
  if (!(y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return false;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/**
 * Date de naissance → « AAAA-MM-JJ » (format attendu par le champ date).
 * Accepte : date Excel, numéro de série, « 12/03/2013 », « 12-03-13 », « 12.03.2013 », « 2013-03-12 ».
 * Une valeur incompréhensible est renvoyée telle quelle (rien n'est perdu).
 */
function parseBirthDate(v) {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return '';
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  }
  if (typeof v === 'number') {
    if (v > 15000 && v < 80000) return parseBirthDate(new Date(Math.round((v - 25569) * 86400000)));
    return String(v);
  }
  const t = String(v).trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(t);
  if (m && validYmd(+m[1], +m[2], +m[3])) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = /^(\d{1,2})[\s/.\-](\d{1,2})[\s/.\-](\d{2}|\d{4})$/.exec(t);
  if (m) {
    let y = +m[3];
    if (m[3].length === 2) y += y <= 30 ? 2000 : 1900;
    if (validYmd(y, +m[2], +m[1])) return `${y}-${pad(+m[2])}-${pad(+m[1])}`;
  }
  return t;
}

/** « AAAA-MM-JJ » → Date UTC (pour écrire une vraie date dans Excel), sinon null. */
function isoToDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!m || !validYmd(+m[1], +m[2], +m[3])) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
}

module.exports = { norm, fieldForHeader, mapHeaders, parseBirthDate, isoToDate };
