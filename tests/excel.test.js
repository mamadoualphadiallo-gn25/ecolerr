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
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'decembre.fixture.json'), 'utf8'));
const SAMPLE = path.join(__dirname, 'fixtures', 'classe-exemple.xlsx');

test('import du classeur d\'origine (anonymisé) : élèves, matières, notes, paramètres', { skip }, async () => {
  const { state, report } = await excel.importWorkbook(SAMPLE);
  assert.equal(report.students, 187);
  assert.equal(report.subjects, 7);
  assert.equal(report.grades, 1309);
  assert.equal(report.byMonth.dec, 1309);
  assert.equal(report.byMonth.oct, 0);
  assert.equal(state.settings.threshold, 5);
  assert.deepEqual(state.settings.mentions.map((m) => m.min), [0, 5, 6, 7, 8, 9]);
  assert.deepEqual(state.settings.subjects.map((s) => s.name), ['Dictée et questions', 'Rédaction', 'Calcule ecrit', 'Histoire', 'Géographie', 'Science', 'ECM']);
  assert.equal(state.settings.decisions.annualFail, 'Redouble');
  assert.equal(state.settings.classe, '6 ème Année');
});

test('les calculs sur le classeur importé = valeurs calculées par Excel', { skip }, async () => {
  const { state } = await excel.importWorkbook(SAMPLE);
  const res = E.compute(state);
  fx.expected.decembre.forEach((exp, i) => {
    assert.equal(res.periods.dec.avgs[i], exp.avg, `moyenne élève ${i + 1}`);
    assert.equal(res.periods.dec.ranks[i], exp.rank, `rang élève ${i + 1}`);
  });
  const stats = E.classStats(state, res, 'dec');
  assert.equal(stats.mean, fx.classement.statsByRow['10']);
  assert.equal(stats.admis, fx.classement.statsByRow['15']);
});

test('export puis ré-import : mêmes données et mêmes résultats', { skip }, async () => {
  const { state } = await excel.importWorkbook(SAMPLE);
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ecolerr-xl-')), 'export.xlsx');
  const r = await excel.exportWorkbook(state, out, 'dec');
  assert.ok(r.sheets.includes('Classement') && r.sheets.includes('Note Finale') && r.sheets.includes('Trimestre 2'));
  assert.equal(r.sheets.length, 1 + 1 + 9 + 3 + 1 + 1);

  const back = await excel.importWorkbook(out);
  assert.equal(back.report.students, 187);
  assert.equal(back.report.grades, 1309);
  assert.deepEqual(back.state.settings.subjects.map((s) => [s.name, s.coef]), state.settings.subjects.map((s) => [s.name, s.coef]));
  assert.deepEqual(back.state.settings.mentions, state.settings.mentions);
  const a = E.compute(state);
  const b = E.compute(back.state);
  for (const k of ['dec', 't1', 'final']) assert.deepEqual(b.periods[k].avgs, a.periods[k].avgs, k);
  assert.deepEqual(b.periods.dec.ranks, a.periods.dec.ranks);
});

test('fichier invalide ou sans onglet Inscription : message clair', { skip }, async () => {
  const junk = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ecolerr-xl-')), 'faux.xlsx');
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
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ecolerr-xl-')), 'mini.xlsx');
  await wb.xlsx.writeFile(f);
  const { state, report } = await excel.importWorkbook(f);
  assert.equal(report.students, 2);
  assert.equal(report.grades, 1);
  assert.equal(state.students[0].sexe, 'F');
  assert.equal(state.students[1].sexe, 'M');
  assert.equal(state.grades[state.students[0].id].oct[state.settings.subjects[0].id], 12.5);
  assert.ok(report.warnings.some((w) => /invalide/.test(w)));
});

test('export puis ré-import : sexe, naissance, lieu, parent, téléphone, observations conservés', { skip }, async () => {
  const { state } = await excel.importWorkbook(SAMPLE);
  const infos = [
    { sexe: 'F', naissance: '2013-03-12', lieu: 'Conakry', parent: 'Mamadou Diallo', tel: '0622123456', obs: 'Nouvelle élève' },
    { sexe: 'M', naissance: '2012-11-05', lieu: 'Labé', parent: 'Fatoumata Bah', tel: '664000111', obs: '' },
  ];
  infos.forEach((x, i) => Object.assign(state.students[i], x));
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ecolerr-xl-')), 'export-infos.xlsx');
  await excel.exportWorkbook(state, out, 'dec');
  const back = await excel.importWorkbook(out);
  infos.forEach((x, i) => {
    for (const k of Object.keys(x)) assert.equal(back.state.students[i][k], x[k], `élève ${i + 1} : ${k}`);
  });
  assert.equal(back.report.info.sexe, 2);
  assert.equal(back.report.info.naissance, 2);
  assert.equal(back.report.info.matricule, 187);
});
