'use strict';
/*
 * Tests d'import / export Excel. Nécessitent la dépendance « exceljs » : ils sont ignorés si elle
 * n'est pas installée (poste sans npm) et exécutés systématiquement par GitHub Actions.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let excel = null;
try {
  require.resolve('exceljs');
  excel = require('../src/main/excel');
} catch (_) {
  /* exceljs absent */
}
const skip = excel ? false : 'exceljs non installé';

const E = require('../src/core/engine');
const Schema = require('../src/core/schema');
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'decembre.fixture.json'), 'utf8'));
const SAMPLE = path.join(__dirname, 'fixtures', 'classe-exemple.xlsx');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ecolerr-xl-'));

/** Importe un classeur et le range dans une école vide, comme le fait l'application. */
async function load(file, programId = 'primaire', className = '6 ème Année') {
  const { data, report } = await excel.importWorkbook(file);
  const r = Schema.addImportedClass(Schema.defaultState(), data, { programId, className });
  return { data, report, state: r.state, classId: r.classId, warnings: r.warnings };
}

test('import du classeur d\'origine (anonymisé) : élèves, matières, notes, paramètres', { skip }, async () => {
  const { data, report, state, classId } = await load(SAMPLE);
  assert.equal(report.students, 187);
  assert.equal(report.subjects, 7);
  assert.equal(report.grades, 1309);
  assert.equal(report.byMonth.dec, 1309);
  assert.equal(report.byMonth.oct, 0);
  assert.equal(data.settings.threshold, 5);
  const cs = E.classState(state, classId);
  assert.equal(cs.settings.threshold, 5);
  assert.deepEqual(cs.settings.mentions.map((m) => m.min), [0, 5, 6, 7, 8, 9]);
  assert.deepEqual(cs.settings.subjects.map((s) => s.name), ['Dictée et questions', 'Rédaction', 'Calcule ecrit', 'Histoire', 'Géographie', 'Science', 'ECM']);
  assert.equal(cs.settings.decisions.annualFail, 'Redouble');
  assert.equal(cs.students.length, 187);
  assert.equal(state.classes.length, 1);
});

test('les calculs sur le classeur importé = valeurs calculées par Excel (Compo 1 primaire)', { skip }, async () => {
  const { state, classId } = await load(SAMPLE);
  const cs = E.classState(state, classId);
  const res = E.compute(cs);
  fx.expected.decembre.forEach((exp, i) => {
    assert.equal(res.periods.dec.avgs[i], exp.avg, `moyenne élève ${i + 1}`);
    assert.equal(res.periods.dec.ranks[i], exp.rank, `rang élève ${i + 1}`);
  });
  const stats = E.classStats(cs, res, 'dec');
  assert.equal(stats.mean, fx.classement.statsByRow['10']);
  assert.equal(stats.admis, fx.classement.statsByRow['15']);
});

test('export de la classe puis ré-import : mêmes données et mêmes résultats', { skip }, async () => {
  const a = await load(SAMPLE);
  const csA = E.classState(a.state, a.classId);
  const out = path.join(tmp(), 'export.xlsx');
  const r = await excel.exportWorkbook(csA, out, 'dec');
  assert.ok(r.sheets.includes('Classement') && r.sheets.includes('Note Finale'));

  const b = await load(out);
  assert.equal(b.report.students, 187);
  assert.equal(b.report.grades, 1309);
  const csB = E.classState(b.state, b.classId);
  assert.deepEqual(csB.settings.subjects.map((s) => [s.name, s.coef]), csA.settings.subjects.map((s) => [s.name, s.coef]));
  assert.deepEqual(csB.settings.mentions, csA.settings.mentions);
  const ra = E.compute(csA);
  const rb = E.compute(csB);
  for (const k of ['dec', 'final']) assert.deepEqual(rb.periods[k].avgs, ra.periods[k].avgs, k);
  assert.deepEqual(rb.periods.dec.ranks, ra.periods.dec.ranks);
});

test('export d\'une classe de collège : feuilles par mois, semestres, classement ; ré-import identique', { skip }, async () => {
  const subs = [{ id: 'm1', name: 'Maths', coef: 2 }, { id: 'm2', name: 'Français', coef: 1 }];
  let st = Schema.defaultState();
  st = Schema.normalizeState(Object.assign(st, {
    classes: [{ id: 'c1', name: '7ème A', programId: 'college', teacher: 'M. Sow' }],
    students: [
      { id: 'e1', classId: 'c1', matricule: 'A1', nom: 'Sow', prenom: 'Awa', sexe: 'F', naissance: '2012-03-04', lieu: 'Conakry', parent: 'X', tel: '620000000', obs: '' },
      { id: 'e2', classId: 'c1', matricule: 'A2', nom: 'Bah', prenom: 'Ali', sexe: 'M' },
    ],
  }));
  st.programs.find((p) => p.id === 'college').subjects = subs;
  st.grades = { e1: {}, e2: {} };
  for (const pk of ['oct', 'nov', 'dec', 'jan', 'fev', 'mar', 'avr', 'mai', 'jun']) {
    st.grades.e1[pk] = { m1: 14, m2: 12 };
    st.grades.e2[pk] = { m1: 8, m2: 10 };
  }
  st = Schema.normalizeState(st);
  const cs = E.classState(st, 'c1');
  const out = path.join(tmp(), 'college.xlsx');
  const r = await excel.exportWorkbook(cs, out, 's1');
  for (const n of ['Octobre', 'Janvier', 'Juin', 'Semestre 1', 'Semestre 2', 'Note Finale', 'Classement']) assert.ok(r.sheets.includes(n), n);

  const back = await load(out, 'college', '7ème A');
  const csB = E.classState(back.state, back.classId);
  assert.equal(back.report.students, 2);
  assert.equal(back.report.grades, 36);
  const ra = E.compute(cs);
  const rb = E.compute(csB);
  for (const k of ['oct', 'jan', 's1', 's2', 'final']) assert.deepEqual(rb.periods[k].avgs, ra.periods[k].avgs, k);
  assert.equal(csB.students[0].naissance, '2012-03-04');
});

test('fichier invalide ou sans onglet Inscription : message clair', { skip }, async () => {
  const junk = path.join(tmp(), 'faux.xlsx');
  fs.writeFileSync(junk, 'ceci n\'est pas un classeur');
  await assert.rejects(() => excel.importWorkbook(junk), /Impossible de lire ce fichier Excel/);

  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet('Autre').getCell('A1').value = 'x';
  const other = path.join(path.dirname(junk), 'autre.xlsx');
  await wb.xlsx.writeFile(other);
  await assert.rejects(() => excel.importWorkbook(other), /Inscription/);
});

test('notes invalides dans le classeur : ignorées et signalées', { skip }, async () => {
  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  const par = wb.addWorksheet('Parametre');
  par.getCell('A9').value = 'Matière';
  par.getCell('A10').value = 'Maths';
  par.getCell('B10').value = 2;
  par.getCell('A25').value = 'Seuil de réussite (moyenne /20)';
  par.getCell('B25').value = 10;
  const ins = wb.addWorksheet('Inscription');
  ['N°', 'Matricule', 'Nom', 'Prénom', 'Sexe (M/F)'].forEach((h, i) => (ins.getCell(5, i + 1).value = h));
  ins.getRow(6).values = [1, '7', 'Sow', 'Awa', 'Féminin'];
  ins.getRow(7).values = [2, '8', 'Bah', 'Ali', 'g'];
  const oct = wb.addWorksheet('Octobre');
  ['N°', 'Matricule', 'Nom', 'Prénom', 'Sexe', 'Maths'].forEach((h, i) => (oct.getCell(5, i + 1).value = h));
  oct.getCell('F6').value = '12,5'; // texte avec virgule : accepté
  oct.getCell('F7').value = 25; // hors bornes : refusé
  const f = path.join(tmp(), 'mini.xlsx');
  await wb.xlsx.writeFile(f);
  const { report, state, classId } = await load(f, 'college', 'Test');
  assert.equal(report.students, 2);
  assert.equal(report.grades, 1);
  const cs = E.classState(state, classId);
  assert.equal(cs.students[0].sexe, 'F');
  assert.equal(cs.students[1].sexe, 'M');
  assert.equal(state.grades[cs.students[0].id].oct[cs.settings.subjects[0].id], 12.5);
  assert.ok(report.warnings.some((w) => /invalide/.test(w)));
});

test('export puis ré-import : sexe, naissance, lieu, parent, téléphone, observations conservés', { skip }, async () => {
  const a = await load(SAMPLE);
  const infos = [
    { sexe: 'F', naissance: '2013-03-12', lieu: 'Conakry', parent: 'Mamadou Diallo', tel: '0622123456', obs: 'Nouvelle élève' },
    { sexe: 'M', naissance: '2012-11-05', lieu: 'Labé', parent: 'Fatoumata Bah', tel: '664000111', obs: '' },
  ];
  infos.forEach((x, i) => Object.assign(a.state.students[i], x));
  const out = path.join(tmp(), 'export-infos.xlsx');
  await excel.exportWorkbook(E.classState(a.state, a.classId), out, 'dec');
  const back = await load(out);
  const cs = E.classState(back.state, back.classId);
  infos.forEach((x, i) => {
    for (const k of Object.keys(x)) assert.equal(cs.students[i][k], x[k], `élève ${i + 1} : ${k}`);
  });
  assert.equal(back.report.info.sexe, 2);
  assert.equal(back.report.info.naissance, 2);
  assert.equal(back.report.info.matricule, 187);
});

test('base de données de l\'école : export Excel et JSON', { skip }, async () => {
  const a = await load(SAMPLE);
  const dir = tmp();
  const x = await excel.exportSchoolWorkbook(a.state, path.join(dir, 'ecole.xlsx'));
  assert.equal(x.classes, 1);
  assert.equal(x.students, 187);
  assert.equal(x.grades, 1309);
  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path.join(dir, 'ecole.xlsx'));
  assert.ok(wb.worksheets.length >= 6, 'LisezMoi + 5 tables');
  assert.equal(wb.worksheets[0].name, 'LisezMoi');

  const j = excel.exportSchoolJson(a.state, path.join(dir, 'ecole.json'));
  assert.equal(j.students, 187);
  const db = JSON.parse(fs.readFileSync(path.join(dir, 'ecole.json'), 'utf8'));
  assert.equal(db.tables.students.length, 187);
  assert.equal(db.tables.grades.length, 1309);
});

test('export : résultats en ordre de mérite, avec le matricule (feuilles de semestre et Classement)', { skip }, async () => {
  let st = Schema.defaultState();
  st = Schema.normalizeState(Object.assign(st, {
    classes: [{ id: 'c1', name: '7ème A', programId: 'college', teacher: '' }],
    students: [
      { id: 'e1', classId: 'c1', matricule: 'A1', nom: 'Faible', prenom: 'Un' },
      { id: 'e2', classId: 'c1', matricule: 'A2', nom: 'Fort', prenom: 'Deux' },
    ],
  }));
  st.programs.find((p) => p.id === 'college').subjects = [{ id: 'm1', name: 'Maths', coef: 1 }];
  st.grades = { e1: {}, e2: {} };
  for (const pk of ['oct', 'nov', 'dec', 'jan', 'fev', 'mar', 'avr', 'mai', 'jun']) {
    st.grades.e1[pk] = { m1: 6 };
    st.grades.e2[pk] = { m1: 17 };
  }
  st = Schema.normalizeState(st);
  const out = path.join(tmp(), 'merite.xlsx');
  await excel.exportWorkbook(E.classState(st, 'c1'), out, 's1');
  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(out);
  for (const name of ['Semestre 1', 'Semestre 2', 'Note Finale']) {
    const ws = wb.getWorksheet(name);
    assert.equal(ws.getCell('B6').value, 'A2', name + ' : le premier est rang 1');
    assert.equal(ws.getCell('B7').value, 'A1', name);
    assert.equal(ws.getCell('A6').value, 2, name + ' : le N° reste le numéro d\'inscription');
  }
  const cl = wb.getWorksheet('Classement');
  assert.equal(cl.getCell('A7').value, 1);
  assert.equal(cl.getCell('B7').value, 'A2');
  assert.equal(cl.getCell('B6').value, 'Matricule');
});
