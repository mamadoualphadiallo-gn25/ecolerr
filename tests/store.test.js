'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Store, MAX_BACKUPS } = require('../src/main/store');
const S = require('../src/core/schema');

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'ecolerr-test-'));
}

function sample(n = 3) {
  const st = S.defaultState();
  st.settings.school = 'École Test';
  st.programs.find((p) => p.id === 'college').subjects = [{ id: 'a', name: 'Maths', coef: 2 }];
  st.classes = [{ id: 'c1', name: '6A', programId: 'college', teacher: '' }];
  st.students = Array.from({ length: n }, (_, i) => ({ id: 's' + i, classId: 'c1', nom: 'Nom' + i, prenom: 'P' + i, sexe: 'M', matricule: String(i) }));
  st.grades = { s0: { oct: { a: 14.5 } } };
  return st;
}

test('premier lancement : données vides, pas de récupération', () => {
  const store = new Store(tmp());
  const r = store.load();
  assert.equal(r.fresh, true);
  assert.equal(r.recovered, null);
  assert.equal(r.state.students.length, 0);
});

test('enregistrement puis relecture : les données sont conservées', () => {
  const dir = tmp();
  new Store(dir).save(sample());
  const r = new Store(dir).load(); // « redémarrage » : nouvelle instance
  assert.equal(r.fresh, false);
  assert.equal(r.state.settings.school, 'École Test');
  assert.equal(r.state.students.length, 3);
  assert.equal(r.state.grades.s0.oct.a, 14.5);
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), []); // aucun résidu
});

test('un état invalide est refusé et n\'écrase pas le fichier existant', () => {
  const dir = tmp();
  const store = new Store(dir);
  store.save(sample());
  const bad = sample();
  bad.grades.s0.oct.a = 99;
  assert.throws(() => store.save(bad), /entre 0 et 20/);
  assert.equal(new Store(dir).load().state.grades.s0.oct.a, 14.5);
});

test('fichier principal corrompu : repli sur la copie précédente, fichier abîmé conservé', () => {
  const dir = tmp();
  const store = new Store(dir);
  store.save(sample(2));
  store.save(sample(3)); // crée le .bak avec la version à 2 élèves
  fs.writeFileSync(path.join(dir, 'ecolerr-data.json'), '{"version":1,"settings":'); // tronqué
  const r = new Store(dir).load();
  assert.ok(r.recovered);
  assert.equal(r.recovered.from, 'copie précédente');
  assert.equal(r.state.students.length, 2);
  assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('ecolerr-data.corrompu-')));
});

test('tout est corrompu : repli sur la dernière sauvegarde', () => {
  const dir = tmp();
  const store = new Store(dir);
  store.save(sample(4));
  store.createBackup(sample(4), 'manuelle');
  fs.writeFileSync(path.join(dir, 'ecolerr-data.json'), 'n\'importe quoi');
  fs.writeFileSync(path.join(dir, 'ecolerr-data.json.bak'), '');
  const r = new Store(dir).load();
  assert.ok(r.recovered.from.startsWith('sauvegarde '));
  assert.equal(r.state.students.length, 4);
});

test('sauvegarde manuelle, liste, restauration (avec sauvegarde de sécurité préalable)', () => {
  const dir = tmp();
  const store = new Store(dir);
  store.save(sample(3));
  const name = store.createBackup(sample(3), 'manuelle');
  assert.ok(store.listBackups().some((b) => b.name === name));

  const current = store.save(sample(5));
  const restored = store.restore(current, path.join(dir, 'backups', name));
  assert.equal(restored.students.length, 3);
  assert.ok(store.listBackups().some((b) => b.reason === 'avant-restauration'));
  assert.equal(new Store(dir).load().state.students.length, 3);
});

test('restauration d\'un fichier invalide : refusée sans rien modifier', () => {
  const dir = tmp();
  const store = new Store(dir);
  const cur = store.save(sample(3));
  const junk = path.join(dir, 'junk.ecolerr-backup');
  fs.writeFileSync(junk, 'pas du json');
  assert.throws(() => store.restore(cur, junk), /n'est pas une sauvegarde/);
  assert.equal(new Store(dir).load().state.students.length, 3);
});

test('export vers un emplacement choisi puis restauration depuis cet emplacement', () => {
  const dir = tmp();
  const store = new Store(dir);
  const out = path.join(tmp(), 'ma-sauvegarde.ecolerr-backup');
  store.exportBackupTo(out, sample(2));
  assert.equal(new Store(tmp()).readBackupFile(out).students.length, 2);
});

test('sauvegarde automatique : une seule par 24 h et jamais pour des données vides', () => {
  const store = new Store(tmp());
  assert.equal(store.autoBackupIfDue(S.defaultState()), null);
  assert.ok(store.autoBackupIfDue(sample()));
  assert.equal(store.autoBackupIfDue(sample()), null);
});

test('rotation : au plus ' + MAX_BACKUPS + ' sauvegardes conservées', () => {
  const dir = tmp();
  const store = new Store(dir);
  for (let i = 0; i < MAX_BACKUPS + 6; i++) {
    const n = store.createBackup(sample(1), 'manuelle');
    const f = path.join(dir, 'backups', n);
    const t = new Date(Date.now() - (MAX_BACKUPS + 6 - i) * 1000);
    fs.utimesSync(f, t, t);
    // noms uniques même dans la même seconde
    fs.renameSync(f, f.replace('.ecolerr-backup', `-${i}-manuelle.ecolerr-backup`));
  }
  assert.ok(store.listBackups().length <= MAX_BACKUPS + 1);
});

test('données de la version 1 : copie de sécurité avant conversion, puis conversion en école', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ecolerr-v1-'));
  const v1 = {
    version: 1,
    settings: { school: 'Ecole', classe: '6 ème', subjects: [{ id: 'm1', name: 'Maths', coef: 2 }] },
    students: [{ id: 'e1', matricule: '1', nom: 'Sow', prenom: 'Awa' }],
    grades: { e1: { dec: { m1: 15 } } },
  };
  fs.writeFileSync(path.join(dir, 'ecolerr-data.json'), JSON.stringify(v1));
  const st = new Store(dir);
  const r = st.load();
  assert.equal(r.state.version, 2);
  assert.equal(r.state.classes.length, 1);
  assert.equal(r.state.classes[0].programId, 'primaire');
  assert.equal(r.state.students[0].classId, r.state.classes[0].id);
  const bk = st.listBackups().filter((b) => /avant-mise-a-jour/.test(b.name));
  assert.equal(bk.length, 1);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'backups', bk[0].name), 'utf8'));
  assert.equal(saved.version, 1);
});
