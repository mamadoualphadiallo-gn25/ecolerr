/*
 * Moteur de calcul d'Ecolerr.
 *
 * Reproduit à l'identique les règles du classeur Excel « NOTE 6ème » :
 *  - moyenne du mois      = Σ(note × coef) ÷ Σ(coef des matières notées), arrondie à 2 décimales
 *  - moyenne du trimestre = moyenne simple des moyennes mensuelles disponibles
 *  - moyenne annuelle     = moyenne simple des moyennes de trimestre disponibles
 *  - rang                 = ordre décroissant, les ex æquo partagent le rang (le suivant saute)
 *  - mention              = dernière tranche dont le seuil est ≤ moyenne
 *  - décision             = comparaison au seuil de réussite
 *
 * Module sans dépendance, utilisable dans Node (main, tests) et dans le renderer.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EcolerrEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_STUDENTS = 500;
  const MAX_SUBJECTS = 12;
  const MAX_GRADE = 20;

  const MONTHS = [
    { key: 'oct', label: 'Octobre' },
    { key: 'nov', label: 'Novembre' },
    { key: 'dec', label: 'Décembre' },
    { key: 'jan', label: 'Janvier' },
    { key: 'fev', label: 'Février' },
    { key: 'mar', label: 'Mars' },
    { key: 'avr', label: 'Avril' },
    { key: 'mai', label: 'Mai' },
    { key: 'jun', label: 'Juin' },
  ];

  const TERMS = [
    { key: 't1', label: 'Trimestre 1', months: ['oct', 'nov', 'dec'] },
    { key: 't2', label: 'Trimestre 2', months: ['jan', 'fev', 'mar'] },
    { key: 't3', label: 'Trimestre 3', months: ['avr', 'mai', 'jun'] },
  ];

  const FINAL = { key: 'final', label: 'Note Finale' };

  // Même ordre que la liste déroulante de l'onglet « Classement » du classeur.
  const PERIODS = [
    { key: 'oct', label: 'Octobre', kind: 'month' },
    { key: 'nov', label: 'Novembre', kind: 'month' },
    { key: 'dec', label: 'Décembre', kind: 'month' },
    { key: 't1', label: 'Trimestre 1', kind: 'term' },
    { key: 'jan', label: 'Janvier', kind: 'month' },
    { key: 'fev', label: 'Février', kind: 'month' },
    { key: 'mar', label: 'Mars', kind: 'month' },
    { key: 't2', label: 'Trimestre 2', kind: 'term' },
    { key: 'avr', label: 'Avril', kind: 'month' },
    { key: 'mai', label: 'Mai', kind: 'month' },
    { key: 'jun', label: 'Juin', kind: 'month' },
    { key: 't3', label: 'Trimestre 3', kind: 'term' },
    { key: 'final', label: 'Note Finale', kind: 'final' },
  ];

  const PERIOD_BY_KEY = Object.fromEntries(PERIODS.map((p) => [p.key, p]));

  /** Arrondi « Excel » : moitié vers l'extérieur, insensible aux erreurs binaires (5,425 → 5,43). */
  function round2(x) {
    if (typeof x !== 'number' || !isFinite(x)) return x;
    const sign = x < 0 ? -1 : 1;
    const scaled = parseFloat((Math.abs(x) * 100).toPrecision(15));
    return (sign * Math.round(scaled)) / 100;
  }

  function isNum(v) {
    return typeof v === 'number' && isFinite(v);
  }

  /** Un élève existe dès qu'il a un nom ou un prénom (règle du classeur : C&D<>""). */
  function isActiveStudent(s) {
    return ((s.nom || '') + (s.prenom || '')).trim() !== '';
  }

  /**
   * Noms d'affichage. Les homonymes sont distingués par leur matricule (ou leur numéro),
   * comme la colonne « Nom complet (technique) » du classeur.
   */
  function displayNames(students) {
    const norm = (s) => ((s.nom || '').trim() + '\u0000' + (s.prenom || '').trim()).toLowerCase();
    const counts = new Map();
    students.forEach((s) => {
      if (isActiveStudent(s)) counts.set(norm(s), (counts.get(norm(s)) || 0) + 1);
    });
    return students.map((s, i) => {
      if (!isActiveStudent(s)) return '';
      const base = `${(s.nom || '').trim()} ${(s.prenom || '').trim()}`.trim();
      if (counts.get(norm(s)) > 1) return `${base} (${(s.matricule || '').trim() || 'n°' + (i + 1)})`;
      return base;
    });
  }

  /** Moyenne d'un mois pour un élève. `grades` = { [subjectId]: note }. */
  function monthAverage(grades, subjects) {
    if (!grades) return null;
    let num = 0;
    let den = 0;
    for (const sub of subjects) {
      const v = grades[sub.id];
      if (!isNum(v)) continue; // case vide = matière non comptée
      const c = isNum(sub.coef) && sub.coef > 0 ? sub.coef : 0;
      num += v * c;
      den += c;
    }
    if (den === 0) return null;
    return round2(num / den);
  }

  function meanOfAvailable(values) {
    const nums = values.filter(isNum);
    if (nums.length === 0) return null;
    return round2(nums.reduce((a, b) => a + b, 0) / nums.length);
  }

  /** Rang « compétition » (1, 2, 2, 4) pour les valeurs non nulles. */
  function rankValues(values) {
    return values.map((v) => (isNum(v) ? 1 + values.filter((w) => isNum(w) && w > v).length : null));
  }

  /** Version O(n log n) de rankValues, nécessaire pour 500 élèves × 13 périodes. */
  function rankValuesFast(values) {
    const idx = [];
    values.forEach((v, i) => {
      if (isNum(v)) idx.push(i);
    });
    idx.sort((a, b) => values[b] - values[a] || a - b);
    const ranks = new Array(values.length).fill(null);
    let last = null;
    let lastRank = 0;
    idx.forEach((i, pos) => {
      if (last !== null && values[i] === last) ranks[i] = lastRank;
      else {
        lastRank = pos + 1;
        last = values[i];
        ranks[i] = lastRank;
      }
    });
    return ranks;
  }

  function mentionFor(avg, mentions) {
    if (!isNum(avg) || !mentions || mentions.length === 0) return '';
    let label = mentions[0].label;
    for (const m of mentions) {
      if (avg >= m.min) label = m.label;
    }
    return label;
  }

  function decisionFor(avg, settings, kind) {
    if (!isNum(avg)) return '';
    const d = settings.decisions;
    const pass = avg >= settings.threshold;
    if (kind === 'final') return pass ? d.annualPass : d.annualFail;
    return pass ? d.periodPass : d.periodFail;
  }

  /**
   * Calcule toutes les périodes pour tous les élèves actifs.
   * Retourne { list, periods } ; list[i] ↔ periods[key].avgs[i].
   */
  function compute(state) {
    const settings = state.settings;
    const subjects = settings.subjects;
    const names = displayNames(state.students);
    const list = [];
    state.students.forEach((s, i) => {
      if (isActiveStudent(s)) list.push({ id: s.id, index: i, number: i + 1, name: names[i], student: s });
    });

    const avgsByKey = {};
    for (const m of MONTHS) {
      avgsByKey[m.key] = list.map((e) => {
        const g = state.grades[e.id];
        return monthAverage(g && g[m.key], subjects);
      });
    }
    for (const t of TERMS) {
      avgsByKey[t.key] = list.map((_, i) => meanOfAvailable(t.months.map((mk) => avgsByKey[mk][i])));
    }
    avgsByKey.final = list.map((_, i) => meanOfAvailable(TERMS.map((t) => avgsByKey[t.key][i])));

    const periods = {};
    for (const p of PERIODS) {
      const avgs = avgsByKey[p.key];
      periods[p.key] = {
        key: p.key,
        label: p.label,
        kind: p.kind,
        avgs,
        ranks: rankValuesFast(avgs),
        mentions: avgs.map((a) => mentionFor(a, settings.mentions)),
        decisions: avgs.map((a) => decisionFor(a, settings, p.kind)),
        counted: avgs.filter(isNum).length,
      };
    }
    const position = new Map(list.map((e, i) => [e.id, i]));
    return { list, periods, position };
  }

  /** Résultat d'un élève pour une période. */
  function resultFor(results, studentId, periodKey) {
    const i = results.position.get(studentId);
    const p = results.periods[periodKey];
    if (i === undefined || !p) return null;
    return {
      avg: p.avgs[i],
      rank: p.ranks[i],
      of: p.counted,
      mention: p.mentions[i],
      decision: p.decisions[i],
    };
  }

  /** Classement ordonné (ordre de mérite, stable à égalité). */
  function rankingList(results, periodKey) {
    const p = results.periods[periodKey];
    const rows = [];
    results.list.forEach((e, i) => {
      if (isNum(p.avgs[i])) {
        rows.push({
          id: e.id,
          name: e.name,
          sexe: ((e.student.sexe || '') + '').toUpperCase(),
          avg: p.avgs[i],
          mention: p.mentions[i],
          decision: p.decisions[i],
          _i: i,
        });
      }
    });
    rows.sort((a, b) => b.avg - a.avg || a._i - b._i);
    let lastAvg = null;
    let lastRank = 0;
    rows.forEach((r, pos) => {
      if (lastAvg !== null && r.avg === lastAvg) r.rank = lastRank;
      else {
        r.rank = pos + 1;
        lastAvg = r.avg;
        lastRank = r.rank;
      }
      delete r._i;
    });
    return rows;
  }

  function median(nums) {
    const a = nums.slice().sort((x, y) => x - y);
    const n = a.length;
    if (n === 0) return null;
    return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
  }

  function stdevP(nums) {
    const n = nums.length;
    if (n === 0) return null;
    const mean = nums.reduce((a, b) => a + b, 0) / n;
    return Math.sqrt(nums.reduce((a, b) => a + (b - mean) * (b - mean), 0) / n);
  }

  /** Statistiques de la classe (colonne F de l'onglet « Classement »). */
  function classStats(state, results, periodKey) {
    const settings = state.settings;
    const ranking = rankingList(results, periodKey);
    const avgs = ranking.map((r) => r.avg);
    const effectif = results.list.length;
    const classes = avgs.length;
    const seuil = settings.threshold;
    const admis = avgs.filter((a) => a >= seuil).length;

    const byGender = (g) => {
      const rows = ranking.filter((r) => r.sexe === g);
      const n = rows.length;
      const ok = rows.filter((r) => r.avg >= seuil).length;
      return {
        count: n,
        mean: n ? round2(rows.reduce((a, r) => a + r.avg, 0) / n) : null,
        successRate: n ? ok / n : null,
      };
    };

    const mentions = settings.mentions.map((m, i) => {
      const next = settings.mentions[i + 1];
      const count = avgs.filter((a) => a >= m.min && (next ? a < next.min : true)).length;
      return { label: m.label, count };
    });

    return {
      effectif,
      classes,
      sansNote: effectif - classes,
      mean: classes ? round2(avgs.reduce((a, b) => a + b, 0) / classes) : null,
      max: classes ? Math.max(...avgs) : null,
      min: classes ? Math.min(...avgs) : null,
      median: median(avgs),
      stdev: classes ? round2(stdevP(avgs)) : null,
      admis,
      ajournes: classes - admis,
      successRate: classes ? admis / classes : null,
      girls: byGender('F'),
      boys: byGender('M'),
      mentions,
    };
  }

  /** Moyenne de la classe par matière pour un mois (pied de la grille de saisie). */
  function subjectAverages(state, monthKey) {
    const out = {};
    for (const sub of state.settings.subjects) {
      let sum = 0;
      let n = 0;
      for (const s of state.students) {
        if (!isActiveStudent(s)) continue;
        const g = state.grades[s.id];
        const v = g && g[monthKey] && g[monthKey][sub.id];
        if (isNum(v)) {
          sum += v;
          n++;
        }
      }
      out[sub.id] = n ? round2(sum / n) : null;
    }
    return out;
  }

  /** Classe CSS de couleur d'une moyenne (rouge / orangé / vert clair / vert / vert foncé). */
  function gradeBand(avg, settings) {
    if (!isNum(avg)) return '';
    const ms = settings.mentions;
    if (avg < settings.threshold) return 'band-fail';
    // « Assez bien », « Bien », « Très bien » = tranches 3, 4 et 5 du tableau des mentions
    // (Seuil_AB, Seuil_B, Seuil_TB dans le classeur).
    const ab = ms[2] ? ms[2].min : Infinity;
    const b = ms[3] ? ms[3].min : Infinity;
    const tb = ms[4] ? ms[4].min : Infinity;
    if (avg >= tb) return 'band-excellent';
    if (avg >= b) return 'band-good';
    if (avg >= ab) return 'band-fair';
    return 'band-pass';
  }

  /** Libellé d'un tableau de seuils croissants (mentions, appréciations) pour une valeur donnée. */
  function appreciationFor(value, scale) {
    return mentionFor(value, scale);
  }

  /** Note d'une matière pour une période : mois = note saisie ; trimestre / année = moyenne des périodes qui la composent. */
  function subjectNote(state, studentId, subjectId, periodKey) {
    const p = PERIOD_BY_KEY[periodKey];
    if (p.kind === 'month') {
      const g = state.grades[studentId];
      const v = g && g[periodKey] && g[periodKey][subjectId];
      return isNum(v) ? v : null;
    }
    const parts = p.kind === 'term' ? TERMS.find((t) => t.key === periodKey).months : TERMS.map((t) => t.key);
    return meanOfAvailable(parts.map((k) => subjectNote(state, studentId, subjectId, k)));
  }

  /**
   * Données d'un bulletin (un élève, une période).
   * La moyenne, le rang, la mention et la décision viennent du calcul officiel ; la colonne « notes »
   * affiche la note du mois, ou la moyenne de la matière sur le trimestre / l'année.
   */
  function bulletinData(state, results, studentId, periodKey) {
    const i = results.position.get(studentId);
    if (i === undefined || !PERIOD_BY_KEY[periodKey]) return null;
    const settings = state.settings;
    const entry = results.list[i];
    const p = results.periods[periodKey];
    const rows = [];
    let totalCoef = 0;
    let totalPoints = 0;
    settings.subjects
      .filter((s) => isNum(s.coef) && s.coef > 0)
      .forEach((s) => {
        const note = subjectNote(state, studentId, s.id, periodKey);
        if (isNum(note)) {
          totalCoef += s.coef;
          totalPoints += note * s.coef;
        }
        rows.push({
          n: rows.length + 1,
          name: s.name,
          coef: s.coef,
          note,
          appreciation: isNum(note) ? appreciationFor(note, settings.appreciations || settings.mentions) : '',
        });
      });
    const avg = p.avgs[i];
    const has = isNum(avg);
    return {
      student: entry.student,
      name: entry.name,
      number: entry.number,
      periodKey,
      periodLabel: PERIOD_BY_KEY[periodKey].label,
      kind: PERIOD_BY_KEY[periodKey].kind,
      rows,
      totalCoef,
      totalPoints: round2(totalPoints),
      hasData: has,
      avg: has ? avg : null,
      rank: has ? p.ranks[i] : null,
      of: p.counted,
      mention: has ? p.mentions[i] : '',
      appreciation: has ? appreciationFor(avg, settings.appreciations || settings.mentions) : '',
      decision: has ? p.decisions[i] : '',
    };
  }

  /** Convertit une saisie utilisateur en note valide. */
  function parseGrade(text) {
    if (text === null || text === undefined) return { empty: true };
    const t = String(text).trim().replace(',', '.');
    if (t === '') return { empty: true };
    if (!/^\d+(\.\d+)?$/.test(t)) return { error: 'Saisissez un nombre entre 0 et 20.' };
    const v = Number(t);
    if (v < 0 || v > MAX_GRADE) return { error: 'La note doit être comprise entre 0 et 20.' };
    return { value: v };
  }

  return {
    MAX_STUDENTS,
    MAX_SUBJECTS,
    MAX_GRADE,
    MONTHS,
    TERMS,
    FINAL,
    PERIODS,
    PERIOD_BY_KEY,
    round2,
    isNum,
    isActiveStudent,
    displayNames,
    monthAverage,
    meanOfAvailable,
    rankValues,
    rankValuesFast,
    mentionFor,
    decisionFor,
    compute,
    resultFor,
    rankingList,
    classStats,
    subjectAverages,
    gradeBand,
    parseGrade,
    appreciationFor,
    subjectNote,
    bulletinData,
  };
});
