/*
 * Moteur de calcul d'Ecolerr (école entière : maternelle, primaire, collège, lycée).
 *
 * Règles communes
 *  - moyenne d'un mois / d'une composition = Σ(note × coef) ÷ Σ(coef)  (ou somme ÷ nombre de matières si
 *    la pondération est désactivée pour le cycle), arrondie à 2 décimales « à la Excel ».
 *    Chaque élève doit avoir une note dans TOUTES les matières comptées : sinon pas de moyenne.
 *  - rang = ordre décroissant, les ex æquo partagent le rang (le suivant saute) ; mention = dernière
 *    tranche dont le seuil est ≤ moyenne ; décision = comparaison au seuil de réussite.
 *
 * Maternelle et primaire : 3 compositions (décembre = compo 1, mars = compo 2, juin = compo 3).
 *    Note finale = moyenne des moyennes des compositions.
 *
 * Collège et lycée : une moyenne par mois (octobre → juin). Janvier = compo 1, juin = compo 2.
 *    Semestre 1 = (2 × compo 1 + moyenne des mois d'octobre, novembre, décembre) ÷ 3
 *    Semestre 2 = (2 × compo 2 + moyenne des mois de février, mars, avril, mai) ÷ 3
 *    Moyenne de fin d'année = (semestre 1 + semestre 2) ÷ 2
 *
 * Module sans dépendance, utilisable dans Node (main, tests) et dans le renderer.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EcolerrEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_STUDENTS = 500; // par classe
  const MAX_STUDENTS_TOTAL = 5000; // pour l'école
  const MAX_CLASSES = 100;
  const MAX_SUBJECTS = 20; // par cycle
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

  /** Les quatre cycles. `model` = méthode de calcul. */
  const LEVELS = {
    maternelle: { key: 'maternelle', label: 'Maternelle', model: 'compo3' },
    primaire: { key: 'primaire', label: 'Primaire', model: 'compo3' },
    college: { key: 'college', label: 'Collège', model: 'semestres' },
    lycee: { key: 'lycee', label: 'Lycée', model: 'semestres' },
  };

  /** Les six « programmes » : chacun a ses classes, ses matières et ses coefficients. */
  const PROGRAMS = [
    { id: 'maternelle', level: 'maternelle', label: 'Maternelle', short: 'Maternelle' },
    { id: 'primaire', level: 'primaire', label: 'Primaire', short: 'Primaire' },
    { id: 'college', level: 'college', label: 'Collège', short: 'Collège' },
    { id: 'lycee-sm', level: 'lycee', label: 'Lycée — Sciences mathématiques (SM)', short: 'Lycée SM' },
    { id: 'lycee-se', level: 'lycee', label: 'Lycée — Sciences expérimentales (SE)', short: 'Lycée SE' },
    { id: 'lycee-ss', level: 'lycee', label: 'Lycée — Sciences sociales (SS)', short: 'Lycée SS' },
  ];
  const PROGRAM_BY_ID = Object.fromEntries(PROGRAMS.map((p) => [p.id, p]));

  const monthLabel = (k) => MONTHS.find((m) => m.key === k).label;

  const MODELS = {};

  /**
   * Périodes d'un cycle, dans l'ordre d'affichage.
   *  - entrées (`entry: true`) : les notes se saisissent (mois ou composition) ;
   *  - calculées : semestres, note finale (`type` décrit la formule, `cols` les colonnes affichées).
   */
  function periodModel(level) {
    const model = (LEVELS[level] || LEVELS.primaire).model;
    if (MODELS[model]) return MODELS[model];
    let periods;
    if (model === 'compo3') {
      periods = [
        { key: 'dec', label: 'Compo 1 — Décembre', short: 'Compo 1', kind: 'compo', entry: true, cols: [] },
        { key: 'mar', label: 'Compo 2 — Mars', short: 'Compo 2', kind: 'compo', entry: true, cols: [] },
        { key: 'jun', label: 'Compo 3 — Juin', short: 'Compo 3', kind: 'compo', entry: true, cols: [] },
        { key: 'final', label: 'Note finale (année)', short: 'Note finale', kind: 'final', type: 'mean', parts: ['dec', 'mar', 'jun'], cols: ['dec', 'mar', 'jun'] },
      ];
    } else {
      const m = (k) => {
        const extra = k === 'jan' ? ' (Compo 1)' : k === 'jun' ? ' (Compo 2)' : '';
        return { key: k, label: monthLabel(k) + extra, short: monthLabel(k), kind: 'month', entry: true, cols: [] };
      };
      const s1 = { key: 's1', label: 'Semestre 1', short: 'Semestre 1', kind: 'semester', type: 'semester', months: ['oct', 'nov', 'dec'], compo: 'jan', cols: ['oct', 'nov', 'dec', 'jan'] };
      const s2 = { key: 's2', label: 'Semestre 2', short: 'Semestre 2', kind: 'semester', type: 'semester', months: ['fev', 'mar', 'avr', 'mai'], compo: 'jun', cols: ['fev', 'mar', 'avr', 'mai', 'jun'] };
      const fin = { key: 'final', label: 'Moyenne de fin d\'année', short: 'Fin d\'année', kind: 'final', type: 'both', parts: ['s1', 's2'], cols: ['s1', 's2'] };
      periods = ['oct', 'nov', 'dec', 'jan'].map(m).concat([s1], ['fev', 'mar', 'avr', 'mai', 'jun'].map(m), [s2, fin]);
    }
    const out = { model, periods, byKey: Object.fromEntries(periods.map((p) => [p.key, p])), entries: periods.filter((p) => p.entry), derived: periods.filter((p) => !p.entry) };
    MODELS[model] = out;
    return out;
  }

  /** Période d'une classe d'un cycle donné, ou undefined. */
  function periodOf(level, key) {
    return periodModel(level).byKey[key];
  }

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

  /**
   * Moyenne d'un mois (ou d'une composition) pour un élève. `grades` = { [subjectId]: note }.
   * Toutes les matières comptées (coefficient > 0) doivent avoir une note, sinon pas de moyenne.
   * `weighted` : pondération par les coefficients (par défaut) ; sinon somme des notes ÷ nombre de matières.
   */
  function monthAverage(grades, subjects, weighted) {
    if (!grades) return null;
    const useCoef = weighted !== false;
    let num = 0;
    let den = 0;
    let counted = 0;
    for (const sub of subjects) {
      const c = isNum(sub.coef) && sub.coef > 0 ? sub.coef : 0;
      if (c === 0) continue; // coefficient 0 = matière non comptée
      const v = grades[sub.id];
      if (!isNum(v)) return null; // note manquante : moyenne impossible
      counted++;
      num += v * (useCoef ? c : 1);
      den += useCoef ? c : 1;
    }
    if (counted === 0 || den === 0) return null;
    return round2(num / den);
  }

  /** Nombre de notes présentes / attendues pour un élève sur une période de saisie. */
  function entryProgress(grades, subjects) {
    const need = subjects.filter((s) => isNum(s.coef) && s.coef > 0);
    const have = need.filter((s) => grades && isNum(grades[s.id])).length;
    return { have, need: need.length };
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
   * Valeur d'une période calculée à partir des valeurs de ses composantes (`get(clé)` → nombre ou null).
   * Sert à la fois pour les moyennes générales et pour les notes par matière des bulletins.
   */
  function evalDerived(def, get) {
    if (def.type === 'mean') {
      return meanOfAvailable(def.parts.map(get));
    }
    if (def.type === 'semester') {
      const compo = get(def.compo);
      const months = def.months.map(get);
      if (!isNum(compo) || months.some((v) => !isNum(v))) return null; // compo et tous les mois requis
      const meanMonths = months.reduce((a, b) => a + b, 0) / months.length;
      return round2((2 * compo + meanMonths) / 3);
    }
    if (def.type === 'both') {
      const v = def.parts.map(get);
      if (v.some((x) => !isNum(x))) return null;
      return round2((v[0] + v[1]) / 2);
    }
    return null;
  }

  /**
   * Calcule toutes les périodes pour tous les élèves actifs d'une classe.
   * `state` = { settings:{ level, subjects, weighted, threshold, mentions, decisions }, students, grades }.
   * Retourne { model, list, periods, position } ; list[i] ↔ periods[key].avgs[i].
   */
  function compute(state) {
    const settings = state.settings;
    const subjects = settings.subjects || [];
    const model = periodModel(settings.level);
    const names = displayNames(state.students);
    const list = [];
    state.students.forEach((s, i) => {
      if (isActiveStudent(s)) list.push({ id: s.id, index: i, number: i + 1, name: names[i], student: s });
    });

    const avgsByKey = {};
    for (const p of model.periods) {
      if (p.entry) {
        avgsByKey[p.key] = list.map((e) => {
          const g = state.grades[e.id];
          return monthAverage(g && g[p.key], subjects, settings.weighted);
        });
      } else {
        avgsByKey[p.key] = list.map((_, i) => evalDerived(p, (k) => avgsByKey[k][i]));
      }
    }

    const periods = {};
    for (const p of model.periods) {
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
    return { model, list, periods, position };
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

  /** Indices des élèves (dans results.list) par ordre de mérite ; sans moyenne à la fin, à égalité dans l'ordre de la liste. */
  function meritOrder(results, periodKey) {
    const p = results.periods[periodKey];
    const idx = results.list.map((_, i) => i);
    const has = (i) => p.ranks[i] !== null && p.ranks[i] !== undefined;
    return idx.sort((a, b) => !has(a) - !has(b) || (has(a) ? p.ranks[a] - p.ranks[b] : 0) || a - b);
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

  /**
   * Note d'une matière pour une période : saisie pour un mois / une composition ; pour un semestre ou
   * l'année, la même formule que la moyenne générale appliquée à la matière.
   */
  function subjectNote(state, studentId, subjectId, periodKey) {
    const p = periodModel(state.settings.level).byKey[periodKey];
    if (!p) return null;
    if (p.entry) {
      const g = state.grades[studentId];
      const v = g && g[periodKey] && g[periodKey][subjectId];
      return isNum(v) ? v : null;
    }
    return evalDerived(p, (k) => subjectNote(state, studentId, subjectId, k));
  }

  /**
   * Données d'un bulletin (un élève, une période).
   * La moyenne, le rang, la mention et la décision viennent du calcul officiel ; la colonne « notes »
   * affiche la note du mois / de la composition, ou la note de la matière calculée pour le semestre / l'année.
   */
  function bulletinData(state, results, studentId, periodKey) {
    const i = results.position.get(studentId);
    const per = results.model.byKey[periodKey];
    if (i === undefined || !per) return null;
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
      periodLabel: per.label,
      kind: per.kind,
      level: settings.level,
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

  /**
   * Vue d'une classe : ce que le moteur (et les écrans) manipulent. Les élèves et les notes sont ceux de
   * l'école (mêmes objets, pas de copie) ; les réglages sont ceux de l'école complétés par ceux du cycle.
   */
  function classState(state, classId) {
    const cls = (state.classes || []).find((c) => c.id === classId);
    if (!cls) return null;
    const program = (state.programs || []).find((p) => p.id === cls.programId);
    const meta = PROGRAM_BY_ID[cls.programId];
    if (!program || !meta) return null;
    return {
      classId,
      cls,
      program,
      programMeta: meta,
      level: meta.level,
      settings: Object.assign({}, state.settings, {
        level: meta.level,
        programId: meta.id,
        subjects: program.subjects,
        weighted: program.weighted !== false,
        classe: cls.name,
        teacher: cls.teacher || '',
      }),
      students: state.students.filter((s) => s.classId === classId),
      grades: state.grades,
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
    MAX_STUDENTS_TOTAL,
    MAX_CLASSES,
    MAX_SUBJECTS,
    MAX_GRADE,
    MONTHS,
    LEVELS,
    PROGRAMS,
    PROGRAM_BY_ID,
    periodModel,
    periodOf,
    round2,
    isNum,
    isActiveStudent,
    displayNames,
    monthAverage,
    entryProgress,
    evalDerived,
    meanOfAvailable,
    rankValues,
    rankValuesFast,
    mentionFor,
    decisionFor,
    compute,
    resultFor,
    rankingList,
    meritOrder,
    classStats,
    subjectAverages,
    gradeBand,
    parseGrade,
    appreciationFor,
    subjectNote,
    bulletinData,
    classState,
  };
});
