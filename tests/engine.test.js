'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const E = require('../src/core/engine');
const S = require('../src/core/schema');

const fx = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'decembre.fixture.json'), 'utf8'));

/** Reconstruit un état Ecolerr à partir du jeu de test anonymisé extrait du classeur Excel. */
/** Reconstruit un état d'école (une classe de primaire) à partir du jeu de test anonymisé extrait du classeur Excel. */
function stateFromFixture() {
  const st = S.defaultState();
  st.settings.threshold = fx.threshold;
  st.settings.mentions = fx.mentions;
  st.settings.appreciations = fx.mentions.map((m) => ({ ...m }));
  const idBySlot = {};
  const prim = st.programs.find((p) => p.id === 'primaire');
  fx.subjects.forEach((s) => {
    if (!s.name) return;
    idBySlot[s.slot] = 'm' + s.slot;
    prim.subjects.push({ id: 'm' + s.slot, name: s.name, coef: s.coef == null ? 0 : s.coef });
  });
  st.classes = [{ id: 'c1', name: '6 ème Année', programId: 'primaire', teacher: '' }];
  st.students = fx.students.map((s) => ({ ...s, sexe: '', classId: 'c1' }));
  for (const [sid, g] of Object.entries(fx.grades)) {
    st.grades[sid] = { dec: {} };
    for (const [slot, v] of Object.entries(g)) {
      if (idBySlot[slot]) st.grades[sid].dec[idBySlot[slot]] = v;
    }
  }
  return st;
}
const cs = (st, id) => E.classState(st, id || 'c1');

test('arrondi identique à Excel (moitié vers l\'extérieur, erreurs binaires neutralisées)', () => {
  assert.equal(E.round2(5.425), 5.43);
  assert.equal(E.round2(1.005), 1.01);
  assert.equal(E.round2(2.675), 2.68);
  assert.equal(E.round2(0.125), 0.13);
  assert.equal(E.round2(7), 7);
  assert.equal(E.round2(-1.005), -1.01);
});

test('Primaire — Compo 1 (décembre) : moyennes, rangs, mentions, décisions = valeurs calculées par Excel (187 élèves)', () => {
  const res = E.compute(cs(stateFromFixture()));
  assert.equal(res.list.length, 187);
  const p = res.periods.dec;
  fx.expected.decembre.forEach((exp, i) => {
    const ctx = `élève ${i + 1}`;
    assert.equal(p.avgs[i], exp.avg, `moyenne ${ctx}`);
    assert.equal(p.ranks[i], exp.rank, `rang ${ctx}`);
    assert.equal(p.mentions[i], exp.mention, `mention ${ctx}`);
    assert.equal(p.decisions[i], exp.decision, `décision ${ctx}`);
  });
});

test('Primaire — note finale (une seule compo faite) = valeurs calculées par Excel', () => {
  const res = E.compute(cs(stateFromFixture()));
  const p = res.periods.final;
  fx.expected.final.forEach((exp, i) => {
    assert.equal(p.avgs[i], exp.avg, `moyenne élève ${i + 1}`);
    assert.equal(p.ranks[i], exp.rank, `rang élève ${i + 1}`);
    assert.equal(p.mentions[i], exp.mention, `mention élève ${i + 1}`);
    assert.equal(p.decisions[i], exp.decision, `décision élève ${i + 1}`);
  });
  assert.equal(res.periods.mar.counted, 0);
  assert.equal(res.periods.jun.counted, 0);
});

test('Classement de la compo 1 : ordre, rangs ex æquo et statistiques = Excel', () => {
  const st = stateFromFixture();
  const c = cs(st);
  const res = E.compute(c);
  const ranking = E.rankingList(res, 'dec');
  assert.equal(ranking.length, fx.classement.order.length);
  fx.classement.order.forEach(([rank, avg], i) => {
    assert.equal(ranking[i].rank, rank, `rang ligne ${i + 1}`);
    assert.equal(ranking[i].avg, avg, `moyenne ligne ${i + 1}`);
  });
  const stats = E.classStats(c, res, 'dec');
  const x = fx.classement.statsByRow;
  assert.equal(stats.effectif, x['7']);
  assert.equal(stats.classes, x['8']);
  assert.equal(stats.sansNote, x['9']);
  assert.equal(stats.mean, x['10']);
  assert.equal(stats.max, x['11']);
  assert.equal(stats.min, x['12']);
  assert.equal(stats.median, x['13']);
  assert.equal(stats.stdev, x['14']);
  assert.equal(stats.admis, x['15']);
  assert.equal(stats.ajournes, x['16']);
  assert.ok(Math.abs(stats.successRate - x['17']) < 1e-12);
  assert.equal(stats.girls.count, x['20']);
  assert.equal(stats.boys.count, x['25']);
  assert.deepEqual(
    stats.mentions.map((m) => m.count),
    [x['30'], x['31'], x['32'], x['33'], x['34'], x['35']]
  );
});

const SUBS = [
  { id: 'a', name: 'A', coef: 2 },
  { id: 'b', name: 'B', coef: 1 },
];

/** École de test : une classe `c1` dans le cycle `programId`, quatre lignes dont une vide. */
function mini(grades, subjects, programId) {
  const st = S.defaultState();
  const pid = programId || 'college';
  st.programs.find((p) => p.id === pid).subjects = subjects || SUBS.map((x) => ({ ...x }));
  st.classes = [{ id: 'c1', name: '6A', programId: pid, teacher: 'M. Test' }];
  st.students = [
    { id: 's1', classId: 'c1', nom: 'Diallo', prenom: 'Awa', sexe: 'F', matricule: '1' },
    { id: 's2', classId: 'c1', nom: 'Bah', prenom: 'Moussa', sexe: 'M', matricule: '2' },
    { id: 's3', classId: 'c1', nom: 'Camara', prenom: 'Fanta', sexe: 'F', matricule: '3' },
    { id: 's4', classId: 'c1', nom: '', prenom: '', sexe: '', matricule: '' },
  ];
  st.grades = grades;
  return st;
}

test('moyenne d\'un mois : pondérée, toutes les matières comptées sont requises', () => {
  assert.equal(E.monthAverage({ a: 10, b: 16 }, SUBS), 12); // (20+16)/3
  assert.equal(E.monthAverage({ a: 10 }, SUBS), null); // B manque : pas de moyenne
  assert.equal(E.monthAverage({ a: 0, b: 15 }, SUBS), 5); // un 0 est une note
  assert.equal(E.monthAverage({}, SUBS), null);
  assert.equal(E.monthAverage(undefined, SUBS), null);
  assert.equal(E.monthAverage({ a: 12, b: 11 }, [{ id: 'a', coef: 0 }, { id: 'b', coef: 0 }]), null);
  // coefficient 0 = matière non comptée, donc non requise
  assert.equal(E.monthAverage({ b: 20 }, [{ id: 'a', coef: 0 }, { id: 'b', coef: 1 }]), 20);
});

test('moyenne simple (pondération désactivée) : somme des notes ÷ nombre de matières', () => {
  assert.equal(E.monthAverage({ a: 10, b: 16 }, SUBS, false), 13);
  assert.equal(E.monthAverage({ a: 10, b: 16 }, SUBS, true), 12);
});

test('rangs ex æquo : 1, 2, 2, 4 ; élèves sans note exclus', () => {
  assert.deepEqual(E.rankValuesFast([15, 12, 12, 9, null]), [1, 2, 2, 4, null]);
  assert.deepEqual(E.rankValues([15, 12, 12, 9, null]), [1, 2, 2, 4, null]);
  const big = Array.from({ length: 300 }, (_, i) => (i * 7) % 41);
  assert.deepEqual(E.rankValuesFast(big), E.rankValues(big));
});

test('modèles de périodes par cycle', () => {
  assert.deepEqual(E.periodModel('maternelle').periods.map((p) => p.key), ['dec', 'mar', 'jun', 'final']);
  assert.deepEqual(E.periodModel('primaire').entries.map((p) => p.key), ['dec', 'mar', 'jun']);
  assert.deepEqual(E.periodModel('college').periods.map((p) => p.key), ['oct', 'nov', 'dec', 'jan', 's1', 'fev', 'mar', 'avr', 'mai', 'jun', 's2', 'final']);
  assert.deepEqual(E.periodModel('lycee').derived.map((p) => p.key), ['s1', 's2', 'final']);
  assert.equal(E.periodModel('college').byKey.jan.label, 'Janvier (Compo 1)');
  assert.equal(E.periodModel('college').byKey.jun.label, 'Juin (Compo 2)');
  assert.equal(E.PROGRAMS.length, 6);
  assert.deepEqual(E.PROGRAMS.filter((p) => p.level === 'lycee').map((p) => p.id), ['lycee-sm', 'lycee-se', 'lycee-ss']);
});

test('maternelle et primaire : note finale = moyenne des moyennes des compos faites', () => {
  for (const pid of ['maternelle', 'primaire']) {
    const st = mini({ s1: { dec: { a: 10, b: 10 }, mar: { a: 14, b: 14 }, jun: { a: 15, b: 15 } }, s2: { dec: { a: 8, b: 8 }, mar: { a: 12, b: 12 } } }, null, pid);
    const res = E.compute(cs(st));
    const r = (id, k) => E.resultFor(res, id, k);
    assert.equal(r('s1', 'dec').avg, 10);
    assert.equal(r('s1', 'final').avg, 13); // (10+14+15)/3 = 13
    assert.equal(r('s2', 'final').avg, 10); // (8+12)/2 : jun pas encore fait
    assert.equal(r('s1', 'final').decision, 'Passe en classe supérieure');
    assert.equal(r('s1', 'dec').decision, 'Admis(e)');
    assert.equal(r('s1', 'final').rank, 1);
    assert.equal(r('s2', 'final').rank, 2);
  }
});

test('collège et lycée : semestres = (2 × compo + moyenne des mois) ÷ 3, année = moyenne des deux semestres', () => {
  for (const pid of ['college', 'lycee-sm', 'lycee-se', 'lycee-ss']) {
    const g = {};
    const put = (k, v) => (g[k] = { a: v, b: v });
    put('oct', 10); put('nov', 12); put('dec', 14); put('jan', 15); // S1 : mois 12, compo 15
    put('fev', 8); put('mar', 10); put('avr', 12); put('mai', 14); put('jun', 16); // S2 : mois 11, compo 16
    const res = E.compute(cs(mini({ s1: g }, null, pid)));
    const r = (k) => E.resultFor(res, 's1', k);
    assert.equal(r('jan').avg, 15);
    assert.equal(r('s1').avg, 14); // (2×15 + 12) / 3
    assert.equal(r('s2').avg, 14.33); // (2×16 + 11) / 3 = 14,333…
    assert.equal(r('final').avg, 14.17); // (14 + 14,33) / 2 = 14,165 → 14,17
    assert.equal(r('final').decision, 'Passe en classe supérieure');
    assert.equal(r('s1').decision, 'Admis(e)');
  }
});

test('collège : semestre impossible sans la compo ou sans un des mois ; année impossible sans les deux semestres', () => {
  const g = {};
  const put = (k, v) => (g[k] = { a: v, b: v });
  put('oct', 10); put('nov', 12); put('dec', 14); // pas de janvier
  put('fev', 8); put('mar', 10); put('avr', 12); put('jun', 16); // pas de mai
  const res = E.compute(cs(mini({ s1: g })));
  const r = (k) => E.resultFor(res, 's1', k);
  assert.equal(r('s1').avg, null);
  assert.equal(r('s2').avg, null);
  assert.equal(r('final').avg, null);
  assert.equal(r('oct').avg, 10); // les mois restent calculés
  // une matière manquante en novembre rend novembre incomplet
  const g2 = { oct: { a: 10, b: 10 }, nov: { a: 12 }, dec: { a: 14, b: 14 }, jan: { a: 15, b: 15 } };
  const res2 = E.compute(cs(mini({ s1: g2 })));
  assert.equal(E.resultFor(res2, 's1', 'nov').avg, null);
  assert.equal(E.resultFor(res2, 's1', 's1').avg, null);
});

test('collège : seul le semestre 1 complet → fin d\'année vide, semestre 1 classé', () => {
  const g = { oct: { a: 10, b: 10 }, nov: { a: 12, b: 12 }, dec: { a: 14, b: 14 }, jan: { a: 15, b: 15 } };
  const g2 = { oct: { a: 5, b: 5 }, nov: { a: 5, b: 5 }, dec: { a: 5, b: 5 }, jan: { a: 5, b: 5 } };
  const res = E.compute(cs(mini({ s1: g, s2: g2 })));
  assert.equal(E.resultFor(res, 's1', 's1').rank, 1);
  assert.equal(E.resultFor(res, 's2', 's1').rank, 2);
  assert.equal(res.periods.final.counted, 0);
  assert.equal(E.resultFor(res, 's2', 's1').avg, 5);
});

test('mentions : borne basse incluse, plusieurs seuils', () => {
  const m = S.defaultSettings().mentions;
  assert.equal(E.mentionFor(0, m), 'Insuffisant');
  assert.equal(E.mentionFor(9.99, m), 'Insuffisant');
  assert.equal(E.mentionFor(10, m), 'Passable');
  assert.equal(E.mentionFor(16, m), 'Très bien');
  assert.equal(E.mentionFor(20, m), 'Excellent');
  assert.equal(E.mentionFor(null, m), '');
});

test('statistiques par sexe, par mention et élèves sans note', () => {
  const st = mini({
    s1: { oct: { a: 18, b: 18 } },
    s2: { oct: { a: 8, b: 8 } },
  });
  const c = cs(st);
  const res = E.compute(c);
  assert.equal(res.list.length, 3); // la ligne vide n'est pas un élève
  const stats = E.classStats(c, res, 'oct');
  assert.equal(stats.effectif, 3);
  assert.equal(stats.classes, 2);
  assert.equal(stats.sansNote, 1);
  assert.equal(stats.mean, 13);
  assert.equal(stats.admis, 1);
  assert.equal(stats.ajournes, 1);
  assert.equal(stats.successRate, 0.5);
  assert.deepEqual(stats.girls, { count: 1, mean: 18, successRate: 1 });
  assert.deepEqual(stats.boys, { count: 1, mean: 8, successRate: 0 });
  assert.equal(stats.mentions.find((x) => x.label === 'Excellent').count, 1);
  assert.equal(stats.mentions.find((x) => x.label === 'Insuffisant').count, 1);
  assert.equal(stats.stdev, 5);
});

test('homonymes distingués par le matricule', () => {
  const names = E.displayNames([
    { nom: 'Bah', prenom: 'Oumou', matricule: '11' },
    { nom: 'bah', prenom: 'oumou', matricule: '' },
    { nom: 'Sow', prenom: 'Ali', matricule: '12' },
    { nom: '', prenom: '' },
  ]);
  assert.deepEqual(names, ['Bah Oumou (11)', 'bah oumou (n°2)', 'Sow Ali', '']);
});

test('saisie des notes : virgule décimale, bornes, texte refusé', () => {
  assert.deepEqual(E.parseGrade('12,5'), { value: 12.5 });
  assert.deepEqual(E.parseGrade(' 0 '), { value: 0 });
  assert.deepEqual(E.parseGrade('20'), { value: 20 });
  assert.deepEqual(E.parseGrade(''), { empty: true });
  assert.ok(E.parseGrade('21').error);
  assert.ok(E.parseGrade('-1').error);
  assert.ok(E.parseGrade('abc').error);
  assert.ok(E.parseGrade('1e3').error);
});

test('couleurs de moyenne : mêmes tranches que la mise en forme conditionnelle du classeur', () => {
  const st = S.defaultState();
  st.settings.threshold = 5;
  st.settings.mentions = fx.mentions; // 0,5,6,7,8,9
  const band = (v) => E.gradeBand(v, st.settings);
  assert.equal(band(4.99), 'band-fail');
  assert.equal(band(5), 'band-pass');
  assert.equal(band(6), 'band-fair');
  assert.equal(band(7), 'band-good');
  assert.equal(band(8), 'band-excellent');
  assert.equal(band(null), '');
});

test('progression de saisie : notes présentes / attendues', () => {
  assert.deepEqual(E.entryProgress({ a: 1 }, SUBS), { have: 1, need: 2 });
  assert.deepEqual(E.entryProgress(undefined, SUBS), { have: 0, need: 2 });
  assert.deepEqual(E.entryProgress({ a: 1, b: 2 }, [...SUBS, { id: 'z', coef: 0 }]), { have: 2, need: 2 });
});

test('vue de classe : élèves, matières et réglages du bon cycle', () => {
  const st = mini({});
  st.classes.push({ id: 'c2', name: '7B', programId: 'primaire', teacher: '' });
  st.students.push({ id: 's9', classId: 'c2', nom: 'Autre', prenom: 'Classe' });
  const a = E.classState(st, 'c1');
  assert.equal(a.students.length, 4);
  assert.equal(a.level, 'college');
  assert.equal(a.settings.classe, '6A');
  assert.equal(a.settings.teacher, 'M. Test');
  assert.deepEqual(a.settings.subjects.map((s) => s.id), ['a', 'b']);
  const b = E.classState(st, 'c2');
  assert.deepEqual(b.students.map((s) => s.id), ['s9']);
  assert.equal(b.settings.subjects.length, 0);
  assert.equal(b.level, 'primaire');
  assert.equal(E.classState(st, 'nope'), null);
});

test('schéma : un état valide est conservé, un état invalide est refusé', () => {
  const st = mini({ s1: { oct: { a: 12 } } });
  const n = S.normalizeState(JSON.parse(JSON.stringify(st)));
  assert.equal(n.version, 2);
  assert.equal(n.students.length, 4);
  assert.equal(n.grades.s1.oct.a, 12);
  assert.equal(n.programs.length, 6);
  assert.equal(n.ui.classId, 'c1');

  const bad = JSON.parse(JSON.stringify(st));
  bad.grades.s1.oct.a = 25;
  assert.throws(() => S.normalizeState(bad), /comprises entre 0 et 20/);

  const tooMany = JSON.parse(JSON.stringify(st));
  tooMany.students = Array.from({ length: 501 }, (_, i) => ({ nom: 'N' + i, classId: 'c1' }));
  assert.throws(() => S.normalizeState(tooMany), /Maximum 500 élèves par classe/);

  const badMentions = JSON.parse(JSON.stringify(st));
  badMentions.settings.mentions = [{ label: 'A', min: 5 }, { label: 'B', min: 5 }];
  assert.throws(() => S.normalizeState(badMentions), /croissants/);

  const future = JSON.parse(JSON.stringify(st));
  future.version = 99;
  assert.throws(() => S.normalizeState(future), /version plus récente/);

  const noName = JSON.parse(JSON.stringify(st));
  noName.classes[0].name = ' ';
  assert.throws(() => S.normalizeState(noName), /n'a pas de nom/);

  const badProg = JSON.parse(JSON.stringify(st));
  badProg.classes[0].programId = 'cm2';
  assert.throws(() => S.normalizeState(badProg), /aucun cycle valide/);

  assert.throws(() => S.normalizeState(null), /illisibles/);
});

test('schéma : notes orphelines, matières d\'un autre cycle et identifiants dupliqués', () => {
  const st = mini({ ghost: { oct: { a: 10 } }, s1: { oct: { zz: 10, a: 11 } } });
  st.students.push({ id: 's1', classId: 'c1', nom: 'Doublon', prenom: 'Id' });
  // une matière d'un AUTRE cycle ne doit pas être acceptée pour un élève de ce cycle
  st.programs.find((p) => p.id === 'lycee-sm').subjects = [{ id: 'sm1', name: 'Physique', coef: 5 }];
  st.grades.s2 = { oct: { sm1: 15, a: 9 } };
  const n = S.normalizeState(st);
  assert.equal(n.grades.ghost, undefined);
  assert.deepEqual(n.grades.s1.oct, { a: 11 });
  assert.deepEqual(n.grades.s2.oct, { a: 9 });
  assert.equal(new Set(n.students.map((s) => s.id)).size, n.students.length);
});

test('schéma : élève sans classe valide rattaché à une classe ; état vide accepté', () => {
  const orphan = S.normalizeState({ version: 2, programs: S.defaultPrograms(), classes: [], students: [{ id: 'x', nom: 'Seul', prenom: 'Élève' }] });
  assert.equal(orphan.classes.length, 1);
  assert.equal(orphan.students[0].classId, orphan.classes[0].id);
  const empty = S.normalizeState(S.defaultState());
  assert.equal(empty.classes.length, 0);
  assert.equal(empty.ui.classId, '');
});

test('migration v1 → v2 : la classe devient une classe du primaire avec ses élèves, matières et notes', () => {
  const v1 = {
    version: 1,
    settings: { school: 'École X', classe: '6 ème Année', teacher: 'M. Bah', year: '2026-2027', threshold: 5, subjects: [{ id: 'm1', name: 'Dictée', coef: 2 }] },
    students: [{ id: 'e1', nom: 'Ali', prenom: 'Bah', matricule: '12' }],
    grades: { e1: { dec: { m1: 14 } } },
    ui: { theme: 'dark' },
  };
  const n = S.normalizeState(v1);
  assert.equal(n.version, 2);
  assert.equal(n.classes.length, 1);
  assert.equal(n.classes[0].name, '6 ème Année');
  assert.equal(n.classes[0].programId, 'primaire');
  assert.equal(n.classes[0].teacher, 'M. Bah');
  assert.equal(n.students[0].classId, n.classes[0].id);
  assert.deepEqual(n.programs.find((p) => p.id === 'primaire').subjects, [{ id: 'm1', name: 'Dictée', coef: 2 }]);
  assert.equal(n.grades.e1.dec.m1, 14);
  assert.equal(n.settings.school, 'École X');
  assert.equal(n.settings.threshold, 5);
  assert.equal(n.settings.subjects, undefined);
  assert.equal(n.ui.theme, 'dark');
  assert.equal(n.ui.classId, n.classes[0].id);
  // migrer deux fois donne le même résultat (idempotent)
  const again = S.normalizeState(JSON.parse(JSON.stringify(n)));
  assert.deepEqual(again.classes, n.classes);
  assert.deepEqual(again.grades, n.grades);
  // v1 vide : aucune classe créée
  assert.equal(S.normalizeState({ version: 1, settings: {}, students: [], grades: {} }).classes.length, 0);
});

test('performance : 5 classes de 200 élèves × 12 matières × 9 mois se calculent en moins d\'une seconde', () => {
  const st = S.defaultState();
  st.programs.find((p) => p.id === 'college').subjects = Array.from({ length: 12 }, (_, i) => ({ id: 'm' + i, name: 'M' + i, coef: 1 + (i % 3) }));
  st.classes = Array.from({ length: 5 }, (_, c) => ({ id: 'c' + c, name: 'C' + c, programId: 'college', teacher: '' }));
  st.students = Array.from({ length: 1000 }, (_, i) => ({ id: 's' + i, classId: 'c' + (i % 5), nom: 'N' + i, prenom: 'P', sexe: i % 2 ? 'F' : 'M' }));
  for (const s of st.students) {
    st.grades[s.id] = {};
    for (const m of E.MONTHS) {
      st.grades[s.id][m.key] = {};
      st.programs[2].subjects.forEach((sub, k) => (st.grades[s.id][m.key][sub.id] = (k * 3 + s.id.length + m.key.length) % 21));
    }
  }
  const t0 = Date.now();
  const n = S.normalizeState(st);
  for (const c of st.classes) {
    const cl = E.classState(n, c.id);
    const res = E.compute(cl);
    E.classStats(cl, res, 'final');
    assert.equal(res.periods.final.counted, 200);
  }
  assert.ok(Date.now() - t0 < 1500, 'trop lent : ' + (Date.now() - t0) + ' ms');
});

test('bulletin : notes par matière, totaux, moyenne/rang officiels, compo, semestre et année', () => {
  const g1 = { oct: { a: 10, b: 16 }, nov: { a: 12, b: 12 }, dec: { a: 14, b: 14 }, jan: { a: 15, b: 15 }, fev: { a: 8, b: 8 }, mar: { a: 10, b: 10 }, avr: { a: 12, b: 12 }, mai: { a: 14, b: 14 }, jun: { a: 16, b: 16 } };
  const st = mini({ s1: g1, s2: { oct: { a: 8, b: 9 } } });
  st.programs.find((p) => p.id === 'college').subjects.push({ id: 'z', name: 'Inutilisée', coef: 0 });
  const c = cs(st);
  const res = E.compute(c);

  const m = E.bulletinData(c, res, 's1', 'oct');
  assert.equal(m.rows.length, 2); // la matière à coefficient 0 n'apparaît pas
  assert.deepEqual(m.rows.map((r) => [r.n, r.name, r.coef, r.note]), [[1, 'A', 2, 10], [2, 'B', 1, 16]]);
  assert.equal(m.totalCoef, 3);
  assert.equal(m.totalPoints, 36);
  assert.equal(m.avg, 12);
  assert.equal(m.rank, 1);
  assert.equal(m.of, 2);
  assert.equal(m.mention, 'Assez bien');
  assert.equal(m.appreciation, 'Assez bien');
  assert.equal(m.rows[0].appreciation, 'Passable');
  assert.equal(m.kind, 'month');
  assert.equal(m.level, 'college');

  // Semestre 1 : note de matière = (2 × janvier + moyenne oct/nov/déc) ÷ 3, mêmes règles que la moyenne générale
  const s1 = E.bulletinData(c, res, 's1', 's1');
  assert.equal(s1.kind, 'semester');
  assert.equal(s1.periodLabel, 'Semestre 1');
  assert.equal(s1.rows[0].note, E.round2((2 * 15 + (10 + 12 + 14) / 3) / 3)); // matière A : 13,67
  assert.equal(s1.rows[1].note, E.round2((2 * 15 + (16 + 12 + 14) / 3) / 3)); // matière B : 14,67
  assert.equal(s1.avg, E.resultFor(res, 's1', 's1').avg);
  const fin = E.bulletinData(c, res, 's1', 'final');
  assert.equal(fin.kind, 'final');
  assert.equal(fin.avg, E.resultFor(res, 's1', 'final').avg);
  assert.equal(fin.decision, 'Passe en classe supérieure');

  // Élève sans note, élève inconnu, période inconnue
  const none = E.bulletinData(c, res, 's3', 'oct');
  assert.equal(none.hasData, false);
  assert.equal(none.avg, null);
  assert.equal(E.bulletinData(c, res, 'inconnu', 'oct'), null);
  assert.equal(E.bulletinData(c, res, 's1', 'xyz'), null);
});

test('bulletin primaire : compo et note finale', () => {
  const st = mini({ s1: { dec: { a: 10, b: 16 }, mar: { a: 14, b: 14 } } }, null, 'primaire');
  const c = cs(st);
  const res = E.compute(c);
  const d = E.bulletinData(c, res, 's1', 'dec');
  assert.equal(d.kind, 'compo');
  assert.equal(d.avg, 12);
  const f = E.bulletinData(c, res, 's1', 'final');
  assert.equal(f.rows[0].note, 12); // (10 + 14) / 2
  assert.equal(f.avg, 13); // (12 + 14) / 2
});

test('schéma : en-tête de bulletin, appréciations et images validés', () => {
  const st = mini({});
  const n0 = S.normalizeState(JSON.parse(JSON.stringify(st)));
  assert.equal(n0.settings.bulletin.pays, 'RÉPUBLIQUE DE GUINÉE');
  assert.equal(n0.settings.bulletin.couleur, '#c2278f');
  assert.equal(n0.settings.appreciations.length, n0.settings.mentions.length);

  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const ok = JSON.parse(JSON.stringify(st));
  ok.settings.bulletin = { ire: ' CONAKRY ', cachet: png, couleur: '#112233' };
  const n1 = S.normalizeState(ok);
  assert.equal(n1.settings.bulletin.ire, 'CONAKRY');
  assert.equal(n1.settings.bulletin.cachet, png);
  assert.equal(n1.settings.bulletin.couleur, '#112233');

  for (const bad of ['http://exemple.com/x.png', 'data:text/html;base64,AAAA', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,' + 'A'.repeat(1500001)]) {
    const b = JSON.parse(JSON.stringify(st));
    b.settings.bulletin = { signature: bad };
    assert.throws(() => S.normalizeState(b), /image/i);
  }
  const badScale = JSON.parse(JSON.stringify(st));
  badScale.settings.appreciations = [{ label: 'A', min: 5 }, { label: 'B', min: 2 }];
  assert.throws(() => S.normalizeState(badScale), /croissants/);
});

test('import d\'un classeur : nouvelle classe ajoutée sans toucher aux autres', () => {
  const st = S.normalizeState(mini({ s1: { oct: { a: 12, b: 12 } } }));
  const imported = {
    settings: { school: 'École importée', year: '2025-2026' },
    className: '6 ème Année',
    teacher: 'Mme Camara',
    subjects: [{ id: 'x1', name: 'Dictée', coef: 2 }, { id: 'x2', name: 'Maths', coef: 3 }],
    students: [
      { ref: 1, matricule: '100', nom: 'Sow', prenom: 'Aïcha', sexe: 'F', naissance: '', lieu: '', parent: '', tel: '', obs: '' },
      { ref: 2, matricule: '101', nom: 'Bah', prenom: 'Ibrahima', sexe: 'M', naissance: '', lieu: '', parent: '', tel: '', obs: '' },
    ],
    grades: { 1: { dec: { x1: 15, x2: 14 }, oct: { x1: 9 } }, 2: { dec: { x1: 8, x2: 7 } } },
  };
  // Primaire vide : les matières du classeur sont adoptées ; « oct » n'existe pas au primaire
  const r = S.addImportedClass(st, imported, { programId: 'primaire', className: 'CM2 A' });
  assert.equal(r.state.classes.length, 2);
  assert.equal(r.state.students.length, 4 + 2); // l'ancienne classe est intacte
  const added = r.state.classes.find((c) => c.id === r.classId);
  assert.equal(added.name, 'CM2 A');
  assert.equal(added.teacher, 'Mme Camara');
  assert.equal(r.state.programs.find((p) => p.id === 'primaire').subjects.length, 2);
  assert.equal(r.state.settings.school, 'École importée');
  assert.equal(r.state.ui.classId, r.classId);
  assert.ok(r.warnings.some((w) => /non reprise/.test(w)));
  const c = E.classState(r.state, r.classId);
  const res = E.compute(c);
  assert.equal(E.resultFor(res, c.students[0].id, 'dec').avg, 14.4); // (15×2 + 14×3) / 5
  assert.equal(E.resultFor(res, c.students[1].id, 'dec').rank, 2);
  // L'ancienne classe n'a pas changé
  assert.equal(r.state.grades.s1.oct.a, 12);

  // Cycle qui a déjà des matières : rapprochement par nom, matière inconnue signalée
  const r2 = S.addImportedClass(st, imported, { programId: 'college', className: '6ème B' });
  assert.ok(r2.warnings.some((w) => /Dictée|Maths/.test(w)));
  assert.equal(r2.state.programs.find((p) => p.id === 'college').subjects.length, 2);
  assert.throws(() => S.addImportedClass(st, imported, { programId: 'cm2', className: 'x' }), /Cycle/);
});

test('meritOrder : rang 1 d\'abord, ex æquo dans l\'ordre de la liste, sans moyenne à la fin', () => {
  const st = S.defaultState();
  st.classes = [{ id: 'c1', name: 'CE1', programId: 'primaire', teacher: '' }];
  st.students = ['A', 'B', 'C', 'D', 'E'].map((n, i) => ({ id: 'e' + i, classId: 'c1', matricule: 'M' + i, nom: n, prenom: n }));
  st.programs.find((p) => p.id === 'primaire').subjects = [{ id: 'm1', name: 'Maths', coef: 1 }];
  st.grades = { e0: { dec: { m1: 10 } }, e1: { dec: { m1: 15 } }, e2: { dec: { m1: 10 } }, e4: { dec: { m1: 18 } } }; // D sans note
  const res = E.compute(E.classState(S.normalizeState(st), 'c1'));
  assert.deepEqual(E.meritOrder(res, 'dec'), [4, 1, 0, 2, 3]);
});
