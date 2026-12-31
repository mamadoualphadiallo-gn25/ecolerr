'use strict';
/*
 * Import / export Excel.
 *
 *  - Import : lit un classeur « NOTE … » (onglets Parametre, Inscription, Octobre → Juin). Les formules
 *    ne sont pas lues : seules les saisies sont reprises, Ecolerr recalcule tout lui-même. Le résultat
 *    est ajouté à l'école comme NOUVELLE classe (voir Schema.addImportedClass).
 *  - Export d'une classe : classeur de même structure (Parametre, Inscription, périodes de saisie,
 *    semestres ou compos, Note Finale, Classement) avec les résultats calculés, ré-importable.
 *  - Export de l'école : tables à plat pour une autre base de données (Excel ou JSON).
 */
const ExcelJS = require('exceljs');
const Engine = require('../core/engine');
const Schema = require('../core/schema');
const Info = require('../core/studentinfo');
const DbExport = require('../core/dbexport');
const fs = require('node:fs');

const MONTH_SHEETS = {
  oct: 'octobre',
  nov: 'novembre',
  dec: 'decembre',
  jan: 'janvier',
  fev: 'fevrier',
  mar: 'mars',
  avr: 'avril',
  mai: 'mai',
  jun: 'juin',
};

function norm(s) {
  return String(s === null || s === undefined ? '' : s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Valeur « utile » d'une cellule : résultat des formules, texte brut des liens et textes riches. */
function cellValue(cell) {
  let v = cell.value;
  for (let depth = 0; depth < 3 && v !== null && v !== undefined && typeof v === 'object' && !(v instanceof Date); depth++) {
    if ('result' in v) v = v.result;
    else if (v.richText) v = v.richText.map((t) => t.text).join('');
    else if (v.text !== undefined) v = v.text;
    else if (v.error) return null;
    else return null;
  }
  return v === undefined ? null : v;
}

function text(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return isoDate(v);
  return String(v).trim();
}

function isoDate(d) {
  if (isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

function findSheet(wb, wanted) {
  return wb.worksheets.find((ws) => norm(ws.name) === wanted) || null;
}

function parseSexe(v) {
  const t = norm(text(v));
  if (!t) return '';
  if (t[0] === 'f') return 'F'; // F, féminin, fille
  if (t[0] === 'm' || t[0] === 'g' || t[0] === 'h') return 'M'; // M, masculin, garçon, homme
  return '';
}

function parseDate(v) {
  return Info.parseBirthDate(v);
}

/** Retrouve la ligne d'en-tête d'un onglet de saisie : la ligne qui contient « Matricule » en colonne B. */
function findHeaderRow(ws) {
  for (let r = 1; r <= 15; r++) {
    if (norm(text(cellValue(ws.getCell(r, 2)))) === 'matricule') return r;
  }
  return 5;
}

function parseParametres(ws, warnings) {
  const settings = Schema.defaultSettings();
  const subjectSlots = []; // { slot, name, coef }
  const labelRows = [];
  const last = Math.min(ws.rowCount, 120);
  for (let r = 1; r <= last; r++) {
    labelRows.push({ r, a: norm(text(cellValue(ws.getCell(r, 1)))), aRaw: text(cellValue(ws.getCell(r, 1))), b: cellValue(ws.getCell(r, 2)) });
  }
  const byLabel = (prefix) => labelRows.find((x) => x.a.startsWith(prefix));
  const setText = (prefix, key) => {
    const row = byLabel(prefix);
    if (row && text(row.b)) settings[key] = text(row.b);
  };
  setText('ecole', 'school');
  setText('classe', 'classe');
  setText('annee scolaire', 'year');
  setText('titulaire', 'teacher');

  const seuil = byLabel('seuil de reussite');
  if (seuil && typeof seuil.b === 'number') settings.threshold = seuil.b;
  else warnings.push('Seuil de réussite introuvable : valeur par défaut conservée.');

  const decisions = labelRows.filter((x) => x.a.startsWith('decision'));
  decisions.forEach((x) => {
    const val = text(x.b);
    if (!val) return;
    const annual = x.a.includes('annuelle');
    const pass = x.a.includes('>=') || x.a.includes('\u2265');
    if (annual) settings.decisions[pass ? 'annualPass' : 'annualFail'] = val;
    else settings.decisions[pass ? 'periodPass' : 'periodFail'] = val;
  });

  const head = labelRows.find((x) => x.a === 'matiere');
  if (head) {
    for (let k = 0; k < Engine.MAX_SUBJECTS; k++) {
      const r = head.r + 1 + k;
      const name = text(cellValue(ws.getCell(r, 1)));
      if (norm(name).startsWith('total des')) break;
      if (!name) continue;
      const c = cellValue(ws.getCell(r, 2));
      const coef = typeof c === 'number' && isFinite(c) && c >= 0 ? c : 0;
      if (typeof c !== 'number') warnings.push(`Coefficient absent pour « ${name} » : matière importée avec le coefficient 0 (non comptée).`);
      subjectSlots.push({ slot: k, name, coef });
    }
  } else {
    warnings.push('Tableau des matières introuvable dans l\'onglet Parametre.');
  }

  const mh = labelRows.find((x) => x.a === 'mention');
  if (mh) {
    const mentions = [];
    for (let r = mh.r + 1; r < mh.r + 13; r++) {
      const label = text(cellValue(ws.getCell(r, 1)));
      const min = cellValue(ws.getCell(r, 2));
      if (!label || typeof min !== 'number') break;
      mentions.push({ label, min });
    }
    if (mentions.length) {
      settings.mentions = mentions;
      settings.appreciations = mentions.map((m) => ({ ...m })); // même échelle par défaut pour les appréciations
    }
  }
  return { settings, subjectSlots };
}

/**
 * Importe un classeur Excel.
 * @returns {Promise<{data:object, report:{students:number, subjects:number, grades:number, byMonth:object, info:object, warnings:string[]}}>}
 * `data` est ajouté à l'école par Schema.addImportedClass.
 */
async function importWorkbook(file) {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.readFile(file);
  } catch (e) {
    const err = new Error('Impossible de lire ce fichier Excel (fichier corrompu, protégé par mot de passe ou format non pris en charge).');
    err.userMessage = err.message;
    err.cause = e;
    throw err;
  }
  const warnings = [];

  const wsPar = wb.worksheets.find((w) => ['parametre', 'parametres'].includes(norm(w.name)));
  const wsIns = findSheet(wb, 'inscription');
  if (!wsIns) {
    const err = new Error('Onglet « Inscription » introuvable : ce classeur ne ressemble pas à un classeur de notes Ecolerr / NOTE.');
    err.userMessage = err.message;
    throw err;
  }

  let settings = Schema.defaultSettings();
  let slots = [];
  if (wsPar) {
    const parsed = parseParametres(wsPar, warnings);
    settings = parsed.settings;
    slots = parsed.subjectSlots;
  } else warnings.push('Onglet « Parametre » introuvable : paramètres par défaut utilisés.');

  const subjects = slots.map((s) => ({ id: Schema.uid('m'), name: s.name, coef: s.coef }));
  const subjectIdBySlot = new Map(slots.map((s, i) => [s.slot, subjects[i].id]));

  // --- élèves ---
  // Ligne d'en-tête : la première ligne qui contient au moins « nom » et une autre colonne reconnue.
  let insHeader = 0;
  let cols = {};
  for (let r = 1; r <= 15 && !insHeader; r++) {
    const cells = [];
    for (let c = 1; c <= 20; c++) cells.push(text(cellValue(wsIns.getCell(r, c))));
    const m = Info.mapHeaders(cells);
    if (m.nom && Object.keys(m).length >= 3) {
      insHeader = r;
      cols = m;
    }
  }
  if (!insHeader) {
    insHeader = findHeaderRow(wsIns);
    cols = {};
    warnings.push('Titres de colonnes non reconnus dans « Inscription » : positions habituelles utilisées.');
  }
  const cMat = cols.matricule || 2;
  const cNom = cols.nom || 3;
  const cPre = cols.prenom || 4;
  const cSex = cols.sexe || 5;
  const cNai = cols.naissance || 6;
  const cLieu = cols.lieu || 7;
  const cPar = cols.parent || 8;
  const cTel = cols.tel || 9;
  const cObs = cols.obs || 10;

  const students = [];
  const studentAtOffset = new Map(); // décalage depuis l'en-tête → id
  const lastIns = Math.min(wsIns.rowCount, insHeader + Engine.MAX_STUDENTS + 20);
  for (let r = insHeader + 1; r <= lastIns; r++) {
    const nom = text(cellValue(wsIns.getCell(r, cNom)));
    const prenom = text(cellValue(wsIns.getCell(r, cPre)));
    if (!nom && !prenom) continue;
    if (students.length >= Engine.MAX_STUDENTS) {
      warnings.push(`Plus de ${Engine.MAX_STUDENTS} élèves : les suivants n'ont pas été importés.`);
      break;
    }
    const s = {
      ref: Schema.uid('e'),
      matricule: text(cellValue(wsIns.getCell(r, cMat))),
      nom,
      prenom,
      sexe: parseSexe(cellValue(wsIns.getCell(r, cSex))),
      naissance: parseDate(cellValue(wsIns.getCell(r, cNai))),
      lieu: text(cellValue(wsIns.getCell(r, cLieu))),
      parent: text(cellValue(wsIns.getCell(r, cPar))),
      tel: text(cellValue(wsIns.getCell(r, cTel))),
      obs: text(cellValue(wsIns.getCell(r, cObs))),
    };
    students.push(s);
    studentAtOffset.set(r - insHeader, s.ref);
  }

  // --- notes ---
  const grades = {};
  const byMonth = {};
  let total = 0;
  let rejected = 0;
  for (const m of Engine.MONTHS) {
    const ws = findSheet(wb, MONTH_SHEETS[m.key]);
    byMonth[m.key] = 0;
    if (!ws) continue;
    const header = findHeaderRow(ws);
    const lastRow = Math.min(ws.rowCount, header + Engine.MAX_STUDENTS + 20);
    for (let r = header + 1; r <= lastRow; r++) {
      const sid = studentAtOffset.get(r - header);
      if (!sid) continue;
      for (const [slot, subId] of subjectIdBySlot) {
        let v = cellValue(ws.getCell(r, 6 + slot));
        if (v === null || v === '') continue;
        if (typeof v === 'string') {
          const t = v.trim().replace(',', '.');
          if (t === '') continue;
          v = /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
        }
        if (typeof v !== 'number' || !isFinite(v) || v < 0 || v > Engine.MAX_GRADE) {
          rejected++;
          if (rejected <= 10) warnings.push(`Note ignorée (${m.label}, ligne ${r}) : valeur invalide.`);
          continue;
        }
        ((grades[sid] = grades[sid] || {})[m.key] = grades[sid][m.key] || {})[subId] = v;
        byMonth[m.key]++;
        total++;
      }
    }
  }
  if (rejected > 10) warnings.push(`… et ${rejected - 10} autre(s) note(s) invalide(s) ignorée(s).`);

  const info = {};
  for (const f of ['matricule', 'sexe', 'naissance', 'lieu', 'parent', 'tel', 'obs']) info[f] = students.filter((x) => x[f]).length;

  const data = {
    settings: { school: settings.school, year: settings.year, threshold: settings.threshold, decisions: settings.decisions, mentions: settings.mentions, appreciations: settings.appreciations },
    className: settings.classe || '',
    teacher: settings.teacher || '',
    subjects,
    students,
    grades,
  };
  return { data, report: { students: students.length, subjects: subjects.length, grades: total, byMonth, info, warnings } };
}

// ======================= EXPORT =======================

const COLORS = {
  head: 'FF1F3A5F',
  headText: 'FFFFFFFF',
  title: 'FF1F3A5F',
  grey: 'FFF2F2F2',
  fail: 'FFF8C9C4',
  pass: 'FFFCE5B0',
  fair: 'FFD9EFC9',
  good: 'FFA9DCA0',
  excellent: 'FF6DBF6B',
};

const BAND_FILL = { 'band-fail': COLORS.fail, 'band-pass': COLORS.pass, 'band-fair': COLORS.fair, 'band-good': COLORS.good, 'band-excellent': COLORS.excellent };

function styleHeader(row) {
  row.eachCell((c) => {
    c.font = { bold: true, color: { argb: COLORS.headText } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.head } };
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = { bottom: { style: 'thin', color: { argb: 'FF999999' } } };
  });
  row.height = 32;
}

function addTitle(ws, title, subtitle) {
  ws.getCell('A1').value = title;
  ws.getCell('A1').font = { bold: true, size: 15, color: { argb: COLORS.title } };
  if (subtitle) {
    ws.getCell('A2').value = subtitle;
    ws.getCell('A2').font = { italic: true, color: { argb: 'FF555555' } };
  }
}

function subtitleOf(settings) {
  return `École : ${settings.school}     |     Classe : ${settings.classe}     |     Année scolaire : ${settings.year}`;
}

function tint(cell, avg, settings) {
  const f = BAND_FILL[Engine.gradeBand(avg, settings)];
  if (f) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: f } };
}

const SUMMARY_SHEET = { s1: 'Semestre 1', s2: 'Semestre 2', final: 'Note Finale' };

/**
 * Exporte la classe `cs` (vue de classe du moteur : Engine.classState) vers `file`.
 * `rankingPeriod` = période de l'onglet Classement.
 */
async function exportWorkbook(cs, file, rankingPeriod) {
  const settings = cs.settings;
  const model = Engine.periodModel(cs.level);
  const results = Engine.compute(cs);
  const students = cs.students;
  const subjects = settings.subjects;
  const nSub = subjects.length;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ecolerr';
  wb.created = new Date();
  const sub = subtitleOf(settings);

  // --- Parametre ---
  const wp = wb.addWorksheet('Parametre');
  wp.getColumn(1).width = 48;
  wp.getColumn(2).width = 34;
  addTitle(wp, 'PARAMÈTRES', null);
  const put = (r, a, b) => {
    wp.getCell(r, 1).value = a;
    if (b !== undefined) wp.getCell(r, 2).value = b;
  };
  put(3, 'École', settings.school);
  put(4, 'Classe', settings.classe);
  put(5, 'Année scolaire', settings.year);
  put(6, 'Titulaire de la classe', settings.teacher);
  put(7, 'Cycle', cs.programMeta.label);
  put(8, 'Moyenne pondérée par les coefficients', settings.weighted ? 'oui' : 'non');
  put(10, `MATIÈRES ET COEFFICIENTS (${Engine.MAX_SUBJECTS} maximum)`);
  put(11, 'Matière', 'Coefficient');
  styleHeader(wp.getRow(11));
  subjects.forEach((s, k) => put(12 + k, s.name, s.coef));
  let r = 12 + nSub;
  put(r, 'Total des coefficients', subjects.reduce((a, x) => a + x.coef, 0));
  r += 2;
  put(r, 'RÈGLES DE DÉCISION');
  const ruleTitle = r;
  put(r + 1, 'Seuil de réussite (moyenne /20)', settings.threshold);
  put(r + 2, 'Décision mois / compo / semestre si moyenne ≥ seuil', settings.decisions.periodPass);
  put(r + 3, 'Décision mois / compo / semestre si moyenne < seuil', settings.decisions.periodFail);
  put(r + 4, 'Décision annuelle si moyenne ≥ seuil', settings.decisions.annualPass);
  put(r + 5, 'Décision annuelle si moyenne < seuil', settings.decisions.annualFail);
  r += 7;
  put(r, 'MENTIONS (seuils par ordre croissant)');
  const menTitle = r;
  put(r + 1, 'Mention', 'À partir de la moyenne');
  styleHeader(wp.getRow(r + 1));
  settings.mentions.forEach((m, i) => put(r + 2 + i, m.label, m.min));
  [1, 10, ruleTitle, menTitle].forEach((row) => (wp.getCell(row, 1).font = { bold: true, color: { argb: COLORS.title } }));

  // --- Inscription ---
  const wi = wb.addWorksheet('Inscription', { views: [{ state: 'frozen', ySplit: 5 }] });
  addTitle(wi, 'INSCRIPTION DES ÉLÈVES', sub);
  const insHead = ['N°', 'Matricule', 'Nom', 'Prénom', 'Sexe (M/F)', 'Date de naissance', 'Lieu de naissance', 'Parent / Tuteur', 'Téléphone du parent', 'Observations'];
  wi.getRow(5).values = insHead;
  styleHeader(wi.getRow(5));
  [6, 14, 22, 22, 11, 16, 20, 24, 18, 30].forEach((w, i) => (wi.getColumn(i + 1).width = w));
  students.forEach((s, i) => {
    const row = wi.getRow(6 + i);
    row.values = [i + 1, s.matricule, s.nom, s.prenom, s.sexe, Info.isoToDate(s.naissance) || s.naissance, s.lieu, s.parent, s.tel, s.obs];
    row.getCell(6).numFmt = 'dd/mm/yyyy';
    row.getCell(6).alignment = { horizontal: 'center' };
    row.getCell(9).numFmt = '@'; // téléphone : texte (garde les 0 du début)
  });
  wi.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5, column: 10 } };

  const identity = (s, i) => [i + 1, s.matricule, s.nom, s.prenom, s.sexe];
  const identityWidths = [6, 14, 22, 22, 8];
  const monthName = (k) => Engine.MONTHS.find((m) => m.key === k).label;

  // --- Périodes de saisie (mois ou compositions) ---
  for (const per of model.entries) {
    const ws = wb.addWorksheet(monthName(per.key), { views: [{ state: 'frozen', xSplit: 4, ySplit: 5 }] });
    addTitle(ws, per.kind === 'compo' ? `${per.label.toUpperCase()}` : `NOTES DU MOIS DE ${monthName(per.key).toUpperCase()}${per.key === 'jan' ? ' (COMPO 1)' : per.key === 'jun' ? ' (COMPO 2)' : ''}`, sub);
    const head = ['N°', 'Matricule', 'Nom', 'Prénom', 'Sexe', ...subjects.map((x) => x.name), 'Moyenne /20', 'Rang', 'Mention', 'Décision'];
    ws.getRow(5).values = head;
    styleHeader(ws.getRow(5));
    identityWidths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
    for (let k = 0; k < nSub; k++) ws.getColumn(6 + k).width = 13;
    const c0 = 6 + nSub;
    [12, 7, 14, 26].forEach((w, i) => (ws.getColumn(c0 + i).width = w));
    const p = results.periods[per.key];
    students.forEach((s, i) => {
      const row = ws.getRow(6 + i);
      const vals = identity(s, i);
      const g = (cs.grades[s.id] && cs.grades[s.id][per.key]) || {};
      subjects.forEach((x) => vals.push(Engine.isNum(g[x.id]) ? g[x.id] : null));
      const ri = results.position.get(s.id);
      const has = ri !== undefined && Engine.isNum(p.avgs[ri]);
      vals.push(has ? p.avgs[ri] : null, has ? p.ranks[ri] : null, has ? p.mentions[ri] : null, has ? p.decisions[ri] : null);
      row.values = vals;
      if (has) {
        row.getCell(c0).numFmt = '0.00';
        tint(row.getCell(c0), p.avgs[ri], settings);
      }
    });
  }

  // --- Semestres / note finale ---
  for (const per of model.derived) {
    const keys = per.cols;
    const ws = wb.addWorksheet(SUMMARY_SHEET[per.key] || per.short, { views: [{ state: 'frozen', xSplit: 4, ySplit: 5 }] });
    addTitle(ws, `RÉSULTATS — ${per.label.toUpperCase()}`, sub);
    const headCols = keys.map((k) => 'Moy. ' + model.byKey[k].short);
    ws.getRow(5).values = ['N°', 'Matricule', 'Nom', 'Prénom', 'Sexe', ...headCols, 'Moyenne /20', 'Rang', 'Mention', 'Décision'];
    styleHeader(ws.getRow(5));
    identityWidths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
    keys.forEach((_, i) => (ws.getColumn(6 + i).width = 15));
    const c0 = 6 + keys.length;
    [13, 7, 14, 26].forEach((w, i) => (ws.getColumn(c0 + i).width = w));
    const pr = results.periods[per.key];
    // Résultats en ordre de mérite (rang 1 en premier) ; le N° reste le numéro d'inscription.
    const merit = students
      .map((s, i) => ({ s, i, ri: results.position.get(s.id) }))
      .sort((a, b) => {
        const ra = a.ri !== undefined && Engine.isNum(pr.avgs[a.ri]) ? pr.ranks[a.ri] : Infinity;
        const rb = b.ri !== undefined && Engine.isNum(pr.avgs[b.ri]) ? pr.ranks[b.ri] : Infinity;
        return ra === rb ? a.i - b.i : ra < rb ? -1 : 1;
      });
    merit.forEach(({ s, i }, rowIdx) => {
      const ri = results.position.get(s.id);
      const vals = identity(s, i);
      keys.forEach((k) => vals.push(ri !== undefined && Engine.isNum(results.periods[k].avgs[ri]) ? results.periods[k].avgs[ri] : null));
      const has = ri !== undefined && Engine.isNum(pr.avgs[ri]);
      vals.push(has ? pr.avgs[ri] : null, has ? pr.ranks[ri] : null, has ? pr.mentions[ri] : null, has ? pr.decisions[ri] : null);
      const row = ws.getRow(6 + rowIdx);
      row.values = vals;
      for (let c = 6; c <= c0; c++) row.getCell(c).numFmt = '0.00';
      if (has) tint(row.getCell(c0), pr.avgs[ri], settings);
    });
  }

  // --- Classement ---
  const pk = model.byKey[rankingPeriod] ? rankingPeriod : 'final';
  const periodLabel = model.byKey[pk].label;
  const wc = wb.addWorksheet('Classement');
  addTitle(wc, `CLASSEMENT PAR ORDRE DE MÉRITE — ${periodLabel.toUpperCase()}`, sub);
  wc.getCell('A4').value = 'Période :';
  wc.getCell('B4').value = periodLabel;
  wc.getRow(6).values = ['Rang', 'Matricule', 'Nom et prénom', 'Moyenne /20', 'Mention', 'Décision', '', 'STATISTIQUES DE LA CLASSE'];
  styleHeader(wc.getRow(6));
  [7, 14, 34, 13, 16, 28, 3, 34, 14].forEach((w, i) => (wc.getColumn(i + 1).width = w));
  const ranking = Engine.rankingList(results, pk);
  ranking.forEach((rk, i) => {
    const row = wc.getRow(7 + i);
    const stu = students.find((x) => x.id === rk.id);
    row.values = [rk.rank, stu ? stu.matricule : '', rk.name, rk.avg, rk.mention, rk.decision];
    row.getCell(4).numFmt = '0.00';
    tint(row.getCell(4), rk.avg, settings);
  });
  const st = Engine.classStats(cs, results, pk);
  const statRows = [
    ['Effectif inscrit', st.effectif],
    ['Élèves classés (avec moyenne)', st.classes],
    ['Élèves sans moyenne', st.sansNote],
    ['Moyenne de la classe', st.mean],
    ['Moyenne la plus forte', st.max],
    ['Moyenne la plus faible', st.min],
    ['Médiane', st.median],
    ['Écart-type', st.stdev],
    ['Admis (moyenne ≥ seuil)', st.admis],
    ['Ajournés (moyenne < seuil)', st.ajournes],
    ['Taux de réussite', st.successRate],
    [],
    ['FILLES'],
    ['Effectif classé', st.girls.count],
    ['Moyenne', st.girls.mean],
    ['Taux de réussite', st.girls.successRate],
    [],
    ['GARÇONS'],
    ['Effectif classé', st.boys.count],
    ['Moyenne', st.boys.mean],
    ['Taux de réussite', st.boys.successRate],
    [],
    ['RÉPARTITION PAR MENTION'],
    ...st.mentions.map((m) => [m.label, m.count]),
  ];
  statRows.forEach((vals, i) => {
    const rr = 7 + i;
    if (vals.length === 0) return;
    wc.getCell(rr, 8).value = vals[0];
    if (vals.length === 1) wc.getCell(rr, 8).font = { bold: true, color: { argb: COLORS.title } };
    else {
      const c = wc.getCell(rr, 9);
      c.value = vals[1];
      if (/Taux/.test(vals[0])) c.numFmt = '0.0%';
      else if (typeof vals[1] === 'number' && !Number.isInteger(vals[1])) c.numFmt = '0.00';
    }
  });

  await wb.xlsx.writeFile(file);
  return { sheets: wb.worksheets.map((w) => w.name) };
}

/** Exporte toute l'école en tables à plat (feuille « LisezMoi » + une feuille par table). */
async function exportSchoolWorkbook(state, file) {
  const db = DbExport.buildDatabase(state);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ecolerr';
  wb.created = new Date();
  const wr = wb.addWorksheet('LisezMoi');
  wr.getColumn(1).width = 28;
  wr.getColumn(2).width = 18;
  wr.getColumn(3).width = 90;
  DbExport.readmeLines(db).forEach((vals, i) => (wr.getRow(1 + i).values = vals));
  wr.getCell('A1').font = { bold: true, size: 14, color: { argb: COLORS.title } };
  for (const def of Object.values(DbExport.TABLES)) {
    const name = Object.keys(DbExport.TABLES).find((k) => DbExport.TABLES[k] === def);
    const ws = wb.addWorksheet(def.sheet, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.getRow(1).values = def.columns.map((c) => c[1]);
    styleHeader(ws.getRow(1));
    def.columns.forEach((c, i) => (ws.getColumn(i + 1).width = Math.max(12, c[1].length + 4)));
    const keys = def.columns.map((c) => c[0]);
    ws.addRows(db.tables[name].map((row) => keys.map((k) => (row[k] === '' ? null : row[k]))));
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: keys.length } };
  }
  await wb.xlsx.writeFile(file);
  return counts(db);
}

/** Exporte toute l'école en JSON (mêmes tables, clés stables en anglais). */
function exportSchoolJson(state, file) {
  const db = DbExport.buildDatabase(state);
  fs.writeFileSync(file, JSON.stringify(db), 'utf8');
  return counts(db);
}

function counts(db) {
  const t = db.tables;
  return { classes: t.classes.length, students: t.students.length, grades: t.grades.length, results: t.results.length };
}

module.exports = { importWorkbook, exportWorkbook, exportSchoolWorkbook, exportSchoolJson };
