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

test('bulletin : notes par matière, totaux, moyenne/rang officiels, trimestre et année', () => {
  const st = mini({
    s1: { oct: { a: 10, b: 16 }, nov: { a: 14 } },
    s2: { oct: { a: 8, b: 9 } },
  });
  st.settings.subjects.push({ id: 'z', name: 'Inutilisée', coef: 0 });
  const res = E.compute(st);

  const m = E.bulletinData(st, res, 's1', 'oct');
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

  // Mois partiel : seules les matières notées comptent dans les totaux
  const n = E.bulletinData(st, res, 's1', 'nov');
  assert.equal(n.rows[1].note, null);
  assert.equal(n.totalCoef, 2);
  assert.equal(n.avg, 14);

  // Trimestre : note de matière = moyenne des mois ; moyenne générale = calcul officiel
  const t1 = E.bulletinData(st, res, 's1', 't1');
  assert.equal(t1.rows[0].note, 12); // (10 + 14) / 2
  assert.equal(t1.rows[1].note, 16);
  assert.equal(t1.avg, E.resultFor(res, 's1', 't1').avg);
  assert.equal(E.bulletinData(st, res, 's1', 'final').rows[0].note, 12);

  // Élève sans note, élève inconnu
  const none = E.bulletinData(st, res, 's3', 'oct');
  assert.equal(none.hasData, false);
  assert.equal(none.avg, null);
  assert.equal(E.bulletinData(st, res, 'inconnu', 'oct'), null);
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
