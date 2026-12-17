'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const E = require('../src/core/engine');
const S = require('../src/core/schema');

const fx = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'decembre.fixture.json'), 'utf8'));

/** Reconstruit un état Ecolerr à partir du jeu de test anonymisé extrait du classeur Excel. */
function stateFromFixture() {
  const st = S.defaultState();
  st.settings.threshold = fx.threshold;
  st.settings.mentions = fx.mentions;
  const idBySlot = {};
  fx.subjects.forEach((s) => {
    if (!s.name) return;
    idBySlot[s.slot] = 'm' + s.slot;
    st.settings.subjects.push({ id: 'm' + s.slot, name: s.name, coef: s.coef == null ? 0 : s.coef });
  });
  st.students = fx.students.map((s) => ({ ...s, sexe: '' }));
  for (const [sid, g] of Object.entries(fx.grades)) {
    st.grades[sid] = { dec: {} };
    for (const [slot, v] of Object.entries(g)) {
      if (idBySlot[slot]) st.grades[sid].dec[idBySlot[slot]] = v;
    }
  }
  return st;
}

test('arrondi identique à Excel (moitié vers l\'extérieur, erreurs binaires neutralisées)', () => {
  assert.equal(E.round2(5.425), 5.43);
  assert.equal(E.round2(1.005), 1.01);
  assert.equal(E.round2(2.675), 2.68);
  assert.equal(E.round2(0.125), 0.13);
  assert.equal(E.round2(7), 7);
  assert.equal(E.round2(-1.005), -1.01);
});

test('Décembre : moyennes, rangs, mentions et décisions = valeurs calculées par Excel (187 élèves)', () => {
  const st = stateFromFixture();
  const res = E.compute(st);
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

test('Trimestre 1 et Note Finale = valeurs calculées par Excel', () => {
  const res = E.compute(stateFromFixture());
  for (const [key, expKey] of [['t1', 't1'], ['final', 'final']]) {
    const p = res.periods[key];
    fx.expected[expKey].forEach((exp, i) => {
      assert.equal(p.avgs[i], exp.avg, `${key} moyenne élève ${i + 1}`);
      assert.equal(p.ranks[i], exp.rank, `${key} rang élève ${i + 1}`);
      assert.equal(p.mentions[i], exp.mention, `${key} mention élève ${i + 1}`);
      assert.equal(p.decisions[i], exp.decision, `${key} décision élève ${i + 1}`);
    });
  }
  // Les mois sans aucune note restent vides
  assert.equal(res.periods.oct.counted, 0);
  assert.equal(res.periods.t2.counted, 0);
});

test('Classement de Décembre : ordre, rangs ex æquo et statistiques = Excel', () => {
  const st = stateFromFixture();
  const res = E.compute(st);
  const ranking = E.rankingList(res, 'dec');
  assert.equal(ranking.length, fx.classement.order.length);
  fx.classement.order.forEach(([rank, avg], i) => {
    assert.equal(ranking[i].rank, rank, `rang ligne ${i + 1}`);
    assert.equal(ranking[i].avg, avg, `moyenne ligne ${i + 1}`);
  });
  const stats = E.classStats(st, res, 'dec');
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

function mini(grades, subjects) {
  const st = S.defaultState();
  st.settings.subjects = subjects || [
    { id: 'a', name: 'A', coef: 2 },
    { id: 'b', name: 'B', coef: 1 },
  ];
  st.students = [
    { id: 's1', nom: 'Diallo', prenom: 'Awa', sexe: 'F', matricule: '1' },
    { id: 's2', nom: 'Bah', prenom: 'Moussa', sexe: 'M', matricule: '2' },
    { id: 's3', nom: 'Camara', prenom: 'Fanta', sexe: 'F', matricule: '3' },
    { id: 's4', nom: '', prenom: '', sexe: '', matricule: '' },
  ];
  st.grades = grades;
  return st;
}

test('moyenne pondérée : une case vide n\'est pas comptée, un 0 est compté', () => {
  const subs = [
    { id: 'a', name: 'A', coef: 2 },
    { id: 'b', name: 'B', coef: 1 },
  ];
  assert.equal(E.monthAverage({ a: 10, b: 16 }, subs), 12); // (20+16)/3
  assert.equal(E.monthAverage({ a: 10 }, subs), 10); // B ignorée
  assert.equal(E.monthAverage({ a: 0, b: 15 }, subs), 5); // (0+15)/3
  assert.equal(E.monthAverage({}, subs), null);
  assert.equal(E.monthAverage(undefined, subs), null);
  assert.equal(E.monthAverage({ a: 12, b: 11 }, [{ id: 'a', coef: 0 }, { id: 'b', coef: 0 }]), null);
  assert.equal(E.monthAverage({ a: 20, b: 20 }, [{ id: 'a', coef: 0 }, { id: 'b', coef: 1 }]), 20);
});

test('rangs ex æquo : 1, 2, 2, 4 ; élèves sans note exclus', () => {
  assert.deepEqual(E.rankValuesFast([15, 12, 12, 9, null]), [1, 2, 2, 4, null]);
  assert.deepEqual(E.rankValues([15, 12, 12, 9, null]), [1, 2, 2, 4, null]);
  const big = Array.from({ length: 300 }, (_, i) => (i * 7) % 41);
  assert.deepEqual(E.rankValuesFast(big), E.rankValues(big));
});

test('trimestre = moyenne des mois disponibles ; année = moyenne des trimestres disponibles', () => {
  const st = mini({
    s1: { oct: { a: 10, b: 10 }, nov: { a: 14, b: 14 }, jan: { a: 20, b: 20 } },
  });
  const res = E.compute(st);
  const r = (k) => E.resultFor(res, 's1', k);
  assert.equal(r('oct').avg, 10);
  assert.equal(r('t1').avg, 12); // (10+14)/2, décembre vide ignoré
  assert.equal(r('t2').avg, 20);
  assert.equal(r('t3').avg, null);
  assert.equal(r('final').avg, 16); // (12+20)/2
  assert.equal(r('final').decision, 'Passe en classe supérieure');
  assert.equal(r('oct').decision, 'Admis(e)');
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
  const res = E.compute(st);
  assert.equal(res.list.length, 3); // la ligne vide n'est pas un élève
  const stats = E.classStats(st, res, 'oct');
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

test('schéma : un état valide est conservé, un état invalide est refusé', () => {
  const st = mini({ s1: { oct: { a: 12 } } });
  const n = S.normalizeState(JSON.parse(JSON.stringify(st)));
  assert.equal(n.students.length, 4);
  assert.equal(n.grades.s1.oct.a, 12);

  const bad = JSON.parse(JSON.stringify(st));
  bad.grades.s1.oct.a = 25;
  assert.throws(() => S.normalizeState(bad), /comprises entre 0 et 20/);

  const tooMany = JSON.parse(JSON.stringify(st));
  tooMany.students = Array.from({ length: 501 }, (_, i) => ({ nom: 'N' + i }));
  assert.throws(() => S.normalizeState(tooMany), /Maximum 500/);

  const badMentions = JSON.parse(JSON.stringify(st));
  badMentions.settings.mentions = [{ label: 'A', min: 5 }, { label: 'B', min: 5 }];
  assert.throws(() => S.normalizeState(badMentions), /croissants/);

  const future = JSON.parse(JSON.stringify(st));
  future.version = 99;
  assert.throws(() => S.normalizeState(future), /version plus récente/);

  assert.throws(() => S.normalizeState(null), /illisibles/);
});

test('schéma : notes orphelines ignorées et identifiants dupliqués corrigés', () => {
  const st = mini({ ghost: { oct: { a: 10 } }, s1: { oct: { zz: 10, a: 11 } } });
  st.students.push({ id: 's1', nom: 'Doublon', prenom: 'Id' });
  const n = S.normalizeState(st);
  assert.equal(n.grades.ghost, undefined);
  assert.deepEqual(n.grades.s1.oct, { a: 11 });
  assert.equal(new Set(n.students.map((s) => s.id)).size, n.students.length);
});

test('performance : 500 élèves × 12 matières × 9 mois se calcule en moins d\'une seconde', () => {
  const st = S.defaultState();
  st.settings.subjects = Array.from({ length: 12 }, (_, i) => ({ id: 'm' + i, name: 'M' + i, coef: 1 + (i % 3) }));
  st.students = Array.from({ length: 500 }, (_, i) => ({ id: 's' + i, nom: 'N' + i, prenom: 'P', sexe: i % 2 ? 'F' : 'M' }));
  for (const s of st.students) {
    s.sexe = s.sexe;
    st.grades[s.id] = {};
    for (const m of E.MONTHS) {
      st.grades[s.id][m.key] = {};
      st.settings.subjects.forEach((sub, k) => (st.grades[s.id][m.key][sub.id] = (k * 3 + s.id.length + m.key.length) % 21));
    }
  }
  const t0 = Date.now();
  const res = E.compute(st);
  E.classStats(st, res, 'final');
  assert.ok(Date.now() - t0 < 1000, 'calcul trop lent : ' + (Date.now() - t0) + ' ms');
  assert.equal(res.periods.final.counted, 500);
});
