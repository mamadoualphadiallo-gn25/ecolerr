'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/core/schema');
const DB = require('../src/core/dbexport');

function school() {
  const st = S.defaultState();
  st.settings.school = 'École Exemple';
  st.settings.year = '2026-2027';
  st.programs.find((p) => p.id === 'primaire').subjects = [{ id: 'p1', name: 'Dictée', coef: 2 }, { id: 'p2', name: 'Calcul', coef: 3 }];
  st.programs.find((p) => p.id === 'lycee-sm').subjects = [{ id: 'l1', name: 'Maths', coef: 5 }];
  st.classes = [
    { id: 'c1', name: 'CM2 A', programId: 'primaire', teacher: 'Mme Bah' },
    { id: 'c2', name: 'Tle SM', programId: 'lycee-sm', teacher: '' },
    { id: 'c3', name: 'Vide', programId: 'college', teacher: '' },
  ];
  st.students = [
    { id: 'e1', classId: 'c1', matricule: 'M1', nom: 'Sow', prenom: 'Aïcha', sexe: 'F', naissance: '2015-04-02' },
    { id: 'e2', classId: 'c1', matricule: 'M2', nom: 'Bah', prenom: 'Ibrahima', sexe: 'M' },
    { id: 'e3', classId: 'c2', matricule: 'M3', nom: 'Camara', prenom: 'Fanta', sexe: 'F' },
  ];
  st.grades = { e1: { dec: { p1: 15, p2: 14 }, mar: { p1: 10, p2: 12 } }, e2: { dec: { p1: 8 } }, e3: { oct: { l1: 12 }, nov: { l1: 14 } } };
  return S.normalizeState(st);
}

test('tables : classes, matières, élèves', () => {
  const db = DB.buildDatabase(school(), { exportedAt: '2026-12-18T10:00:00Z' });
  assert.equal(db.format, 'ecolerr-export');
  assert.equal(db.version, 1);
  assert.equal(db.school, 'École Exemple');
  assert.equal(db.tables.classes.length, 3);
  assert.deepEqual(db.tables.classes.map((c) => [c.class_name, c.cycle_id, c.students_count]), [['CM2 A', 'primaire', 2], ['Tle SM', 'lycee-sm', 1], ['Vide', 'college', 0]]);
  assert.equal(db.tables.classes[1].level, 'Lycée');
  assert.deepEqual(db.tables.subjects.map((s) => [s.cycle_id, s.name, s.coefficient, s.position]), [['primaire', 'Dictée', 2, 1], ['primaire', 'Calcul', 3, 2], ['lycee-sm', 'Maths', 5, 1]]);
  assert.equal(db.tables.students.length, 3);
  assert.deepEqual(db.tables.students[0], { student_id: 'e1', matricule: 'M1', class_id: 'c1', class_name: 'CM2 A', cycle: 'Primaire', last_name: 'Sow', first_name: 'Aïcha', sex: 'F', birth_date: '2015-04-02', birth_place: '', parent: '', phone: '', remarks: '' });
});

test('tables : notes saisies et résultats calculés', () => {
  const db = DB.buildDatabase(school());
  const g = db.tables.grades;
  assert.equal(g.length, 4 + 1 + 2);
  assert.deepEqual(g[0], { student_id: 'e1', matricule: 'M1', class_id: 'c1', period_key: 'dec', period: 'Compo 1 — Décembre', subject_id: 'p1', subject: 'Dictée', grade: 15 });
  const r = db.tables.results;
  const e1 = r.filter((x) => x.student_id === 'e1');
  // e1 : compo 1 = (15×2+14×3)/5 = 14,4 ; compo 2 = (10×2+12×3)/5 = 11,2 ; finale = 12,8
  assert.deepEqual(e1.map((x) => [x.period_key, x.average, x.rank, x.period_type]), [['dec', 14.4, 1, 'composition'], ['mar', 11.2, 1, 'composition'], ['final', 12.8, 1, 'annee']]);
  assert.equal(e1[0].ranked, 1); // e2 n'a pas toutes ses notes : non classé
  assert.equal(e1[0].decision, 'Admis(e)');
  // e2 n'a aucune moyenne complète ; e3 (lycée SM) n'a pas de mois complet pour un semestre
  assert.equal(r.filter((x) => x.student_id === 'e2').length, 0);
  const e3 = r.filter((x) => x.student_id === 'e3');
  assert.deepEqual(e3.map((x) => x.period_key), ['oct', 'nov']);
});

test('chaque table a ses colonnes déclarées et rien d\'autre', () => {
  const db = DB.buildDatabase(school());
  for (const [name, def] of Object.entries(DB.TABLES)) {
    const keys = def.columns.map((c) => c[0]);
    assert.ok(db.tables[name].length > 0, name);
    for (const row of db.tables[name]) assert.deepEqual(Object.keys(row), keys, name);
  }
});

test('école vide et JSON sérialisable', () => {
  const db = DB.buildDatabase(S.defaultState());
  assert.equal(db.tables.classes.length, 0);
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(db)));
  assert.ok(DB.readmeLines(db).length > 5);
});

test('table des résultats en ordre de mérite pour chaque classe et chaque période', () => {
  const Engine = require('../src/core/engine');
  const S = require('../src/core/schema');
  const { buildDatabase } = require('../src/core/dbexport');
  let st = S.defaultState();
  st.programs.find((p) => p.id === 'primaire').subjects = [{ id: 'm1', name: 'Maths', coef: 1 }];
  st.classes = [{ id: 'c1', name: 'CE1', programId: 'primaire', teacher: '' }];
  st.students = ['A', 'B', 'C', 'D'].map((n, i) => ({ id: 'e' + i, classId: 'c1', matricule: 'M' + i, nom: n, prenom: n }));
  st.grades = { e0: { dec: { m1: 8 } }, e1: { dec: { m1: 16 } }, e2: { dec: { m1: 12 } } }; // D sans note
  st = S.normalizeState(st);
  const db = buildDatabase(st, '2026-01-01T00:00:00Z');
  const dec = db.tables.results.filter((r) => r.period_key === 'dec');
  assert.deepEqual(dec.map((r) => r.matricule), ['M1', 'M2', 'M0']);
  assert.deepEqual(dec.map((r) => r.rank), [1, 2, 3]);
  const order = Engine.meritOrder(Engine.compute(Engine.classState(st, 'c1')), 'dec');
  assert.deepEqual(order, [1, 2, 0, 3]);
});
