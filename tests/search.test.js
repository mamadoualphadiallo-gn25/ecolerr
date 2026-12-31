'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Search = require('../src/core/search');
const Schema = require('../src/core/schema');

function school() {
  const st = Schema.defaultState();
  st.settings.year = '2026-2027';
  st.classes = [
    { id: 'c1', name: 'CE1', programId: 'primaire', teacher: '' },
    { id: 'c2', name: '7ème A', programId: 'college', teacher: '' },
  ];
  st.students = [
    { id: 'e1', classId: 'c1', matricule: '26-0001', nom: 'Diallo', prenom: 'Mamadou Alpha' },
    { id: 'e2', classId: 'c2', matricule: '26-0010', nom: 'Barry', prenom: 'Fatoumata' },
    { id: 'e3', classId: 'c2', matricule: 'A-123', nom: 'Soumah', prenom: 'Élodie' },
    { id: 'e4', classId: 'c1', matricule: '', nom: 'Camara', prenom: 'Sékou' },
  ];
  return st;
}

test('recherche par matricule : exact avant partiel, dans toutes les classes', () => {
  const st = school();
  let r = Search.searchStudents(st, '26-0001');
  assert.equal(r[0].student.id, 'e1');
  assert.equal(r[0].exact, true);
  assert.equal(r[0].classe.name, 'CE1');
  r = Search.searchStudents(st, '260010'); // tirets ignorés
  assert.equal(r[0].student.id, 'e2');
  assert.equal(r[0].classe.id, 'c2');
  r = Search.searchStudents(st, '26-00');
  assert.deepEqual(r.map((x) => x.student.id), ['e1', 'e2']);
  assert.ok(r.every((x) => !x.exact));
  r = Search.searchStudents(st, 'a123');
  assert.equal(r[0].student.id, 'e3');
});

test('recherche par nom : accents, majuscules, ordre nom/prénom indifférents', () => {
  const st = school();
  assert.equal(Search.searchStudents(st, 'elodie')[0].student.id, 'e3');
  assert.equal(Search.searchStudents(st, 'SEKOU camara')[0].student.id, 'e4');
  assert.equal(Search.searchStudents(st, 'alpha diallo')[0].student.id, 'e1');
  assert.equal(Search.searchStudents(st, 'zzz').length, 0);
  assert.equal(Search.searchStudents(st, '   ').length, 0);
});

test('élève sans matricule : trouvé par son nom, jamais par une requête vide de matricule', () => {
  const st = school();
  const r = Search.searchStudents(st, '-');
  assert.equal(r.length, 0);
});

test('matricules générés : uniques dans toute l\'école, suite du plus grand numéro', () => {
  const st = school();
  assert.equal(Schema.nextMatricule(st), '26-0011');
  st.students.push({ id: 'e5', classId: 'c2', matricule: '', nom: 'X', prenom: 'Y' });
  const n = Schema.assignMissingMatricules(st);
  assert.equal(n, 2);
  const all = st.students.map((s) => s.matricule);
  assert.equal(new Set(all.map((m) => m.toLowerCase())).size, all.length);
  assert.equal(st.students.find((s) => s.id === 'e4').matricule, '26-0011');
  assert.equal(st.students.find((s) => s.id === 'e5').matricule, '26-0012');
  assert.equal(Schema.assignMissingMatricules(st), 0);
});

test('matricules générés pour une seule classe', () => {
  const st = school();
  st.students.push({ id: 'e5', classId: 'c2', matricule: '', nom: 'X', prenom: 'Y' });
  assert.equal(Schema.assignMissingMatricules(st, 'c1'), 1);
  assert.equal(st.students.find((s) => s.id === 'e5').matricule, '');
});

test('import de classe : matricules manquants générés, doublons signalés', () => {
  const st = school();
  const imported = {
    settings: {}, className: 'Nouvelle', teacher: '',
    subjects: [{ id: 's1', name: 'Maths', coef: 1 }],
    students: [
      { ref: 1, matricule: '26-0001', nom: 'A', prenom: 'a', sexe: '', naissance: '', lieu: '', parent: '', tel: '', obs: '' },
      { ref: 2, matricule: '', nom: 'B', prenom: 'b', sexe: '', naissance: '', lieu: '', parent: '', tel: '', obs: '' },
    ],
    grades: {},
  };
  const r = Schema.addImportedClass(st, imported, { programId: 'college', className: 'Nouvelle' });
  const mine = r.state.students.filter((s) => s.classId === r.classId);
  assert.equal(mine[1].matricule, '26-0011');
  assert.ok(r.warnings.some((w) => /sans matricule/.test(w)));
  assert.ok(r.warnings.some((w) => /déjà utilisé/.test(w)));
});
