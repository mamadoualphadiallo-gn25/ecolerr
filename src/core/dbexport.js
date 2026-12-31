'use strict';
/*
 * Export de toute l'école sous forme de tables « à plat », prêtes à être chargées dans une autre
 * base de données (une table = une feuille Excel ou une liste JSON). Aucun accès disque ici :
 * ce module construit seulement les tables, il est testé sans Excel.
 *
 * Tables : classes, matieres, eleves, notes (une ligne par note saisie), resultats (une ligne par
 * élève et par période calculée : moyenne, rang, mention, décision).
 */
const Engine = require('./engine');

const FORMAT = 'ecolerr-export';
const FORMAT_VERSION = 1;

const KIND_LABEL = { month: 'mois', compo: 'composition', semester: 'semestre', final: 'annee' };

/** Définition des tables : clé JSON (stable, pour les programmes) et titre de colonne Excel (lisible). */
const TABLES = {
  classes: {
    sheet: 'Classes',
    columns: [
      ['class_id', 'Id classe'],
      ['class_name', 'Classe'],
      ['cycle_id', 'Id cycle'],
      ['cycle', 'Cycle'],
      ['level', 'Niveau'],
      ['teacher', 'Titulaire'],
      ['students_count', 'Effectif'],
    ],
  },
  subjects: {
    sheet: 'Matieres',
    columns: [
      ['subject_id', 'Id matière'],
      ['cycle_id', 'Id cycle'],
      ['cycle', 'Cycle'],
      ['position', 'Ordre'],
      ['name', 'Matière'],
      ['coefficient', 'Coefficient'],
    ],
  },
  students: {
    sheet: 'Eleves',
    columns: [
      ['student_id', 'Id élève'],
      ['matricule', 'Matricule'],
      ['class_id', 'Id classe'],
      ['class_name', 'Classe'],
      ['cycle', 'Cycle'],
      ['last_name', 'Nom'],
      ['first_name', 'Prénom'],
      ['sex', 'Sexe'],
      ['birth_date', 'Date de naissance'],
      ['birth_place', 'Lieu de naissance'],
      ['parent', 'Parent / Tuteur'],
      ['phone', 'Téléphone'],
      ['remarks', 'Observations'],
    ],
  },
  grades: {
    sheet: 'Notes',
    columns: [
      ['student_id', 'Id élève'],
      ['matricule', 'Matricule'],
      ['class_id', 'Id classe'],
      ['period_key', 'Id période'],
      ['period', 'Période'],
      ['subject_id', 'Id matière'],
      ['subject', 'Matière'],
      ['grade', 'Note /20'],
    ],
  },
  results: {
    sheet: 'Resultats',
    columns: [
      ['student_id', 'Id élève'],
      ['matricule', 'Matricule'],
      ['class_id', 'Id classe'],
      ['class_name', 'Classe'],
      ['period_key', 'Id période'],
      ['period', 'Période'],
      ['period_type', 'Type de période'],
      ['average', 'Moyenne /20'],
      ['rank', 'Rang'],
      ['ranked', 'Nombre de classés'],
      ['mention', 'Mention'],
      ['decision', 'Décision'],
    ],
  },
};

/** Construit toutes les tables à partir d'un état d'école (version 2). */
function buildDatabase(state, { exportedAt } = {}) {
  const tables = { classes: [], subjects: [], students: [], grades: [], results: [] };
  const metaOf = Engine.PROGRAM_BY_ID;

  for (const p of state.programs) {
    p.subjects.forEach((s, i) => tables.subjects.push({ subject_id: s.id, cycle_id: p.id, cycle: metaOf[p.id].label, position: i + 1, name: s.name, coefficient: s.coef }));
  }

  for (const cls of state.classes) {
    const cs = Engine.classState(state, cls.id);
    const meta = cs.programMeta;
    const model = Engine.periodModel(cs.level);
    const res = Engine.compute(cs);
    tables.classes.push({
      class_id: cls.id,
      class_name: cls.name,
      cycle_id: meta.id,
      cycle: meta.label,
      level: Engine.LEVELS[cs.level].label,
      teacher: cls.teacher || '',
      students_count: res.list.length,
    });
    cs.students.forEach((s) => {
      tables.students.push({
        student_id: s.id,
        matricule: s.matricule,
        class_id: cls.id,
        class_name: cls.name,
        cycle: meta.label,
        last_name: s.nom,
        first_name: s.prenom,
        sex: s.sexe,
        birth_date: s.naissance,
        birth_place: s.lieu,
        parent: s.parent,
        phone: s.tel,
        remarks: s.obs,
      });
    });
    const subjectName = new Map(cs.settings.subjects.map((s) => [s.id, s.name]));
    for (const e of res.list) {
      const g = state.grades[e.id] || {};
      for (const per of model.entries) {
        const byPeriod = g[per.key];
        if (!byPeriod) continue;
        for (const sub of cs.settings.subjects) {
          const v = byPeriod[sub.id];
          if (!Engine.isNum(v)) continue;
          tables.grades.push({ student_id: e.id, matricule: e.student.matricule, class_id: cls.id, period_key: per.key, period: per.label, subject_id: sub.id, subject: subjectName.get(sub.id), grade: v });
        }
      }
      const i = res.position.get(e.id);
      for (const per of model.periods) {
        const p = res.periods[per.key];
        if (!Engine.isNum(p.avgs[i])) continue;
        tables.results.push({
          student_id: e.id,
          matricule: e.student.matricule,
          class_id: cls.id,
          class_name: cls.name,
          period_key: per.key,
          period: per.label,
          period_type: KIND_LABEL[per.kind],
          average: p.avgs[i],
          rank: p.ranks[i],
          ranked: p.counted,
          mention: p.mentions[i],
          decision: p.decisions[i],
        });
      }
    }
  }

  // Résultats en ordre de mérite : par classe, puis par période, puis par rang (sans rang à la fin).
  const classOrder = new Map(tables.classes.map((c, k) => [c.id, k]));
  const periodOrder = new Map();
  Engine.PROGRAMS.forEach((pr) => Engine.periodModel(pr.level).periods.forEach((pe, k) => periodOrder.has(pe.key) || periodOrder.set(pe.key, k)));
  const rk = (v) => (v === null || v === undefined ? Infinity : v);
  tables.results = tables.results
    .map((r, n) => ({ r, n }))
    .sort((a, b) => classOrder.get(a.r.class_id) - classOrder.get(b.r.class_id) || periodOrder.get(a.r.period_key) - periodOrder.get(b.r.period_key) || (rk(a.r.rank) === rk(b.r.rank) ? a.n - b.n : rk(a.r.rank) < rk(b.r.rank) ? -1 : 1))
    .map((x) => x.r);

  return {
    format: FORMAT,
    version: FORMAT_VERSION,
    exported_at: exportedAt || new Date().toISOString(),
    school: state.settings.school,
    school_year: state.settings.year,
    tables,
  };
}

/** Texte de la feuille « LisezMoi » (Excel) : décrit chaque table pour la personne qui charge la base. */
function readmeLines(db) {
  const t = db.tables;
  return [
    ['Export Ecolerr — données de l\'école pour une autre base de données'],
    [`École : ${db.school || '—'}   |   Année scolaire : ${db.school_year || '—'}   |   Exporté le : ${db.exported_at}`],
    [],
    ['Chaque feuille est une table à plat : première ligne = titres de colonnes, une ligne par enregistrement.'],
    ['Les « Id » relient les tables entre elles (Id classe, Id élève, Id matière, Id cycle, Id période).'],
    [],
    ['Classes', `${t.classes.length} ligne(s)`, 'une ligne par classe'],
    ['Matieres', `${t.subjects.length} ligne(s)`, 'matières et coefficients de chaque cycle (communes à toutes ses classes)'],
    ['Eleves', `${t.students.length} ligne(s)`, 'identité des élèves et classe'],
    ['Notes', `${t.grades.length} ligne(s)`, 'une ligne par note saisie (élève × période × matière)'],
    ['Resultats', `${t.results.length} ligne(s)`, 'une ligne par élève et par période calculée : moyenne, rang, mention, décision'],
    [],
    ['Les dates de naissance sont au format AAAA-MM-JJ ; les notes et moyennes sont sur 20 (point ou virgule décimale selon votre Excel).'],
    ['Ces fichiers contiennent des données personnelles d\'élèves : ne les transmettez qu\'à des destinataires autorisés.'],
  ];
}

module.exports = { FORMAT, FORMAT_VERSION, TABLES, buildDatabase, readmeLines };
