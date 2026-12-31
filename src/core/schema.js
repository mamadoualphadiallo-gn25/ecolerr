/*
 * Schéma des données d'Ecolerr : valeurs par défaut, validation, nettoyage et migration.
 * Toute donnée qui entre dans l'application (fichier local, restauration, import Excel)
 * passe par normalizeState() : rien d'invalide n'atteint le disque ni l'interface.
 *
 * Version 2 : école entière.
 *   settings  : identité de l'école, règles de décision, mentions, appréciations, bulletin (communs)
 *   programs  : 6 programmes fixes (maternelle, primaire, collège, lycée SM / SE / SS), chacun avec ses matières
 *   classes   : { id, name, programId, teacher }
 *   students  : { id, classId, matricule, nom, prenom, … }
 *   grades    : { studentId: { périodeDeSaisie: { subjectId: note } } }
 * Les données de la version 1 (une seule classe) sont migrées automatiquement : la classe devient une
 * classe du primaire (la 6ᵉ année en Guinée) avec ses élèves, ses matières et ses notes.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine'));
  else root.EcolerrSchema = factory(root.EcolerrEngine);
})(typeof self !== 'undefined' ? self : this, function (Engine) {
  'use strict';

  const SCHEMA_VERSION = 2;
  const MONTH_KEYS = Engine.MONTHS.map((m) => m.key);

  function uid(prefix) {
    return (
      (prefix || 'id') +
      Date.now().toString(36).slice(-4) +
      Math.random().toString(36).slice(2, 8)
    );
  }

  function defaultScale() {
    return [
      { label: 'Insuffisant', min: 0 },
      { label: 'Passable', min: 10 },
      { label: 'Assez bien', min: 12 },
      { label: 'Bien', min: 14 },
      { label: 'Très bien', min: 16 },
      { label: 'Excellent', min: 18 },
    ];
  }

  function defaultSettings() {
    return {
      school: '',
      year: '',
      threshold: 10,
      decisions: {
        periodPass: 'Admis(e)',
        periodFail: 'Ajourné(e)',
        annualPass: 'Passe en classe supérieure',
        annualFail: 'Redouble',
      },
      mentions: defaultScale(),
      // Appréciations (par matière et générale) : mêmes principes que les mentions, modifiables.
      appreciations: defaultScale(),
      bulletin: defaultBulletin(),
    };
  }

  function defaultBulletin() {
    return {
      pays: 'RÉPUBLIQUE DE GUINÉE',
      devise: 'Travail-Justice-Solidarité',
      ministere: 'MEPU-A',
      ire: '',
      dep: '',
      slogan: '',
      ville: '',
      signataire: 'Le Directeur Général',
      couleur: '#c2278f',
      logo: '',
      cachet: '',
      signature: '',
    };
  }

  function defaultPrograms() {
    return Engine.PROGRAMS.map((p) => ({ id: p.id, subjects: [], weighted: true }));
  }

  function defaultState() {
    const now = new Date().toISOString();
    return {
      version: SCHEMA_VERSION,
      meta: { createdAt: now, updatedAt: now },
      settings: defaultSettings(),
      programs: defaultPrograms(),
      classes: [],
      students: [],
      grades: {},
      ui: { theme: 'system', classId: '' },
    };
  }

  function str(v, max) {
    if (v === null || v === undefined) return '';
    return String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max || 200);
  }

  function fail(msg) {
    const e = new Error(msg);
    e.userMessage = msg;
    throw e;
  }

  const MAX_IMAGE_CHARS = 1500000;

  function image(v, what) {
    if (v === undefined || v === null || v === '') return '';
    if (typeof v !== 'string' || v.length > MAX_IMAGE_CHARS || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) {
      fail(`L'image « ${what} » est invalide ou trop volumineuse (PNG, JPEG ou WebP, 1 Mo maximum).`);
    }
    return v;
  }

  /** Tableau de seuils croissants (mentions, appréciations). */
  function scale(list, what) {
    if (!Array.isArray(list) || list.length < 1 || list.length > 12) fail(`Le tableau « ${what} » est invalide (1 à 12 lignes).`);
    const out = list.map((m) => ({ label: str(m && m.label, 40), min: Number(m && m.min) }));
    out.forEach((m, i) => {
      if (!m.label) fail(`La ligne n°${i + 1} du tableau « ${what} » n'a pas de nom.`);
      if (!isFinite(m.min) || m.min < 0 || m.min > Engine.MAX_GRADE) {
        fail(`Le seuil « ${m.label} » (${what}) doit être compris entre 0 et 20.`);
      }
      if (i > 0 && m.min <= out[i - 1].min) fail(`Les seuils du tableau « ${what} » doivent être strictement croissants.`);
    });
    return out;
  }

  /** Version 1 (une seule classe) → version 2 (école). */
  function migrateV1(raw) {
    const old = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    const programs = defaultPrograms();
    const prim = programs.find((p) => p.id === 'primaire');
    prim.subjects = Array.isArray(old.subjects) ? old.subjects : [];
    const students = Array.isArray(raw.students) ? raw.students : [];
    const hasClass = students.length > 0 || str(old.classe, 80) !== '' || prim.subjects.length > 0;
    const classes = hasClass ? [{ id: uid('c'), name: str(old.classe, 80) || 'Classe 1', programId: 'primaire', teacher: str(old.teacher, 120) }] : [];
    const settings = Object.assign({}, old);
    delete settings.subjects;
    delete settings.classe;
    delete settings.teacher;
    return Object.assign({}, raw, {
      version: SCHEMA_VERSION,
      settings,
      programs,
      classes,
      students: students.map((s) => Object.assign({}, s, { classId: classes.length ? classes[0].id : '' })),
      ui: Object.assign({}, raw.ui, { classId: classes.length ? classes[0].id : '' }),
    });
  }

  /**
   * Valide la partie « configuration » : réglages de l'école, matières des cycles, classes.
   * Retourne { settings, programs, classes, subjectIds }.
   */
  function normalizeConfig(raw) {
    const base = defaultSettings();
    const rs = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};

    const threshold = Number(rs.threshold);
    if (rs.threshold !== undefined && (!isFinite(threshold) || threshold < 0 || threshold > Engine.MAX_GRADE)) {
      fail('Le seuil de réussite doit être compris entre 0 et 20.');
    }

    const rd = rs.decisions && typeof rs.decisions === 'object' ? rs.decisions : {};
    const settings = {
      school: str(rs.school, 120),
      year: str(rs.year, 40),
      threshold: rs.threshold === undefined ? base.threshold : threshold,
      decisions: {
        periodPass: str(rd.periodPass, 80) || base.decisions.periodPass,
        periodFail: str(rd.periodFail, 80) || base.decisions.periodFail,
        annualPass: str(rd.annualPass, 80) || base.decisions.annualPass,
        annualFail: str(rd.annualFail, 80) || base.decisions.annualFail,
      },
      mentions: base.mentions,
      appreciations: base.appreciations,
      bulletin: base.bulletin,
    };

    if (rs.mentions !== undefined) settings.mentions = scale(rs.mentions, 'mentions');
    settings.appreciations = rs.appreciations !== undefined ? scale(rs.appreciations, 'appréciations') : settings.mentions.map((m) => ({ ...m }));

    const rb = rs.bulletin && typeof rs.bulletin === 'object' ? rs.bulletin : {};
    const bd = defaultBulletin();
    settings.bulletin = {
      pays: rb.pays === undefined ? bd.pays : str(rb.pays, 80),
      devise: rb.devise === undefined ? bd.devise : str(rb.devise, 80),
      ministere: rb.ministere === undefined ? bd.ministere : str(rb.ministere, 60),
      ire: str(rb.ire, 60),
      dep: str(rb.dep, 60),
      slogan: str(rb.slogan, 100),
      ville: str(rb.ville, 60),
      signataire: rb.signataire === undefined ? bd.signataire : str(rb.signataire, 80),
      couleur: /^#[0-9a-fA-F]{6}$/.test(rb.couleur || '') ? rb.couleur : bd.couleur,
      logo: image(rb.logo, 'logo'),
      cachet: image(rb.cachet, 'cachet'),
      signature: image(rb.signature, 'signature'),
    };

    // --- matières par programme (les 6 programmes existent toujours) ---
    const rawPrograms = Array.isArray(raw.programs) ? raw.programs : [];
    const subjectIds = new Set();
    const programs = Engine.PROGRAMS.map((meta) => {
      const rp = rawPrograms.find((p) => p && p.id === meta.id) || {};
      const rsub = rp.subjects === undefined ? [] : rp.subjects;
      if (!Array.isArray(rsub)) fail(`La liste des matières (${meta.label}) est invalide.`);
      if (rsub.length > Engine.MAX_SUBJECTS) fail(`Maximum ${Engine.MAX_SUBJECTS} matières par cycle (${meta.label}).`);
      const subjects = rsub.map((s, i) => {
        const name = str(s && s.name, 60);
        if (!name) fail(`La matière n°${i + 1} (${meta.label}) n'a pas de nom.`);
        const coef = Number(s && s.coef);
        if (!isFinite(coef) || coef < 0 || coef > 100) fail(`Le coefficient de « ${name} » (${meta.label}) est invalide (0 à 100).`);
        let id = str(s && s.id, 40) || uid('m');
        while (subjectIds.has(id)) id = uid('m');
        subjectIds.add(id);
        return { id, name, coef };
      });
      return { id: meta.id, subjects, weighted: rp.weighted !== false };
    });

    // --- classes ---
    const rc = raw.classes === undefined ? [] : raw.classes;
    if (!Array.isArray(rc)) fail('La liste des classes est invalide.');
    if (rc.length > Engine.MAX_CLASSES) fail(`Maximum ${Engine.MAX_CLASSES} classes.`);
    const classIds = new Set();
    const classes = rc.map((c, i) => {
      c = c || {};
      const name = str(c.name, 60);
      if (!name) fail(`La classe n°${i + 1} n'a pas de nom.`);
      if (!Engine.PROGRAM_BY_ID[c.programId]) fail(`La classe « ${name} » n'est rattachée à aucun cycle valide.`);
      let id = str(c.id, 40) || uid('c');
      while (classIds.has(id)) id = uid('c');
      classIds.add(id);
      return { id, name, programId: c.programId, teacher: str(c.teacher, 120) };
    });

    return { settings, programs, classes, subjectIds, classIds };
  }

  /**
   * Valide et nettoie un état. Lance une Error (avec .userMessage en français) si le contenu
   * est inexploitable ; corrige silencieusement le reste (espaces, doublons d'identifiants…).
   */
  function normalizeState(raw) {
    if (!raw || typeof raw !== 'object') fail('Les données sont vides ou illisibles.');
    if (raw.version !== undefined && raw.version > SCHEMA_VERSION) {
      fail('Ces données proviennent d\'une version plus récente d\'Ecolerr. Mettez le logiciel à jour.');
    }
    if (!raw.version || raw.version < 2 || !Array.isArray(raw.programs)) raw = migrateV1(raw);

    const cfg = normalizeConfig(raw);
    const { settings, programs, classes, classIds } = cfg;

    const rst = raw.students === undefined ? [] : raw.students;
    if (!Array.isArray(rst)) fail('La liste des élèves est invalide.');
    if (rst.length > Engine.MAX_STUDENTS_TOTAL) fail(`Maximum ${Engine.MAX_STUDENTS_TOTAL} élèves.`);

    // Élève sans classe valide : rattaché à la première classe, ou à une classe « Sans classe » créée au besoin.
    let fallbackClass = classes[0] || null;
    const perClass = new Map();
    const studentIds = new Set();
    const studentProgram = new Map();
    const programById = new Map(programs.map((p) => [p.id, p]));
    const students = rst.map((s) => {
      s = s || {};
      let id = str(s.id, 40) || uid('e');
      while (studentIds.has(id)) id = uid('e');
      studentIds.add(id);
      let sexe = str(s.sexe, 1).toUpperCase();
      if (sexe !== 'M' && sexe !== 'F') sexe = '';
      let classId = str(s.classId, 40);
      if (!classIds.has(classId)) {
        if (!fallbackClass) {
          fallbackClass = { id: uid('c'), name: 'Sans classe', programId: 'primaire', teacher: '' };
          classes.push(fallbackClass);
          classIds.add(fallbackClass.id);
        }
        classId = fallbackClass.id;
      }
      perClass.set(classId, (perClass.get(classId) || 0) + 1);
      if (perClass.get(classId) > Engine.MAX_STUDENTS) {
        const c = classes.find((x) => x.id === classId);
        fail(`Maximum ${Engine.MAX_STUDENTS} élèves par classe (classe « ${c ? c.name : ''} »).`);
      }
      return {
        id,
        classId,
        matricule: str(s.matricule, 40),
        nom: str(s.nom, 80),
        prenom: str(s.prenom, 80),
        sexe,
        naissance: str(s.naissance, 20),
        lieu: str(s.lieu, 80),
        parent: str(s.parent, 120),
        tel: str(s.tel, 40),
        obs: str(s.obs, 300),
      };
    });
    students.forEach((s) => {
      const c = classes.find((x) => x.id === s.classId);
      studentProgram.set(s.id, programById.get(c.programId));
    });

    // Notes : seules celles d'un élève existant, dans une matière de son cycle, restent.
    const grades = {};
    const rg = raw.grades && typeof raw.grades === 'object' ? raw.grades : {};
    for (const sid of Object.keys(rg)) {
      if (!studentIds.has(sid)) continue; // notes orphelines ignorées
      const byMonth = rg[sid];
      if (!byMonth || typeof byMonth !== 'object') continue;
      const allowed = new Set(studentProgram.get(sid).subjects.map((x) => x.id));
      for (const mk of Object.keys(byMonth)) {
        if (!MONTH_KEYS.includes(mk)) continue;
        const bySub = byMonth[mk];
        if (!bySub || typeof bySub !== 'object') continue;
        for (const subId of Object.keys(bySub)) {
          if (!allowed.has(subId)) continue;
          const v = bySub[subId];
          if (v === null || v === '' || v === undefined) continue;
          if (typeof v !== 'number' || !isFinite(v) || v < 0 || v > Engine.MAX_GRADE) {
            fail(`Une note est invalide (« ${String(v).slice(0, 12)} ») : les notes doivent être comprises entre 0 et 20.`);
          }
          ((grades[sid] = grades[sid] || {})[mk] = grades[sid][mk] || {})[subId] = v;
        }
      }
    }

    const ru = raw.ui && typeof raw.ui === 'object' ? raw.ui : {};
    const theme = ['system', 'light', 'dark'].includes(ru.theme) ? ru.theme : 'system';
    const classId = classIds.has(ru.classId) ? ru.classId : classes.length ? classes[0].id : '';
    const now = new Date().toISOString();
    const rm = raw.meta && typeof raw.meta === 'object' ? raw.meta : {};
    return {
      version: SCHEMA_VERSION,
      meta: { createdAt: str(rm.createdAt, 40) || now, updatedAt: str(rm.updatedAt, 40) || now },
      settings,
      programs,
      classes,
      students,
      grades,
      ui: { theme, classId },
    };
  }

  /**
   * Ajoute une classe importée (depuis un classeur Excel) à un état existant, sans toucher au reste.
   * `imported` = { settings:{school,year,threshold,decisions,mentions,appreciations}, className, teacher,
   *               subjects:[{id,name,coef}], students:[{ref,…}], grades:{ref:{période:{subjectId:note}}} }
   * Retourne { state, warnings, classId }.
   */
  function addImportedClass(state, imported, { programId, className }) {
    if (!Engine.PROGRAM_BY_ID[programId]) fail('Cycle de destination invalide.');
    const next = JSON.parse(JSON.stringify(state));
    const warnings = [];
    const program = next.programs.find((p) => p.id === programId);

    // Matières : on adopte celles du classeur si le cycle n'en a pas encore ; sinon on rapproche par nom.
    const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
    const subMap = new Map(); // id importé → id du cycle
    if (!program.subjects.length) {
      imported.subjects.forEach((s) => {
        const id = uid('m');
        program.subjects.push({ id, name: s.name, coef: s.coef });
        subMap.set(s.id, id);
      });
    } else {
      const unmatched = [];
      imported.subjects.forEach((s) => {
        const hit = program.subjects.find((x) => norm(x.name) === norm(s.name));
        if (hit) subMap.set(s.id, hit.id);
        else unmatched.push(s.name);
      });
      if (unmatched.length) warnings.push(`Matières du classeur absentes du cycle (notes non reprises) : ${unmatched.join(', ')}.`);
    }

    const cls = { id: uid('c'), name: str(className, 60) || 'Classe importée', programId, teacher: str(imported.teacher, 120) };
    next.classes.push(cls);
    const refToId = new Map();
    imported.students.forEach((s) => {
      const id = uid('e');
      refToId.set(String(s.ref), id);
      next.students.push({ id, classId: cls.id, matricule: s.matricule, nom: s.nom, prenom: s.prenom, sexe: s.sexe, naissance: s.naissance, lieu: s.lieu, parent: s.parent, tel: s.tel, obs: s.obs });
    });
    // Matricules : ceux qui manquent sont générés ; ceux déjà utilisés ailleurs dans l'école sont signalés.
    const before = new Set(state.students.map((x) => String(x.matricule || '').trim().toLowerCase()).filter(Boolean));
    const dup = [...new Set(next.students.filter((x) => x.classId === cls.id).map((x) => String(x.matricule || '').trim()).filter((m) => m && before.has(m.toLowerCase())))];
    const generated = assignMissingMatricules(next, cls.id);
    if (generated) warnings.push(`${generated} élève(s) sans matricule : des matricules ont été générés automatiquement.`);
    if (dup.length) warnings.push(`Matricule(s) déjà utilisé(s) dans une autre classe : ${dup.slice(0, 5).join(', ')}${dup.length > 5 ? '…' : ''}. Corrigez-les dans « Élèves » pour que la recherche par matricule reste fiable.`);
    const allowed = new Set(Engine.periodModel(Engine.PROGRAM_BY_ID[programId].level).entries.map((p) => p.key));
    let dropped = 0;
    for (const ref of Object.keys(imported.grades)) {
      const id = refToId.get(ref);
      if (!id) continue;
      for (const pk of Object.keys(imported.grades[ref])) {
        for (const subId of Object.keys(imported.grades[ref][pk])) {
          const target = subMap.get(subId);
          if (!allowed.has(pk) || !target) {
            dropped++;
            continue;
          }
          ((next.grades[id] = next.grades[id] || {})[pk] = next.grades[id][pk] || {})[target] = imported.grades[ref][pk][subId];
        }
      }
    }
    if (dropped) warnings.push(`${dropped} note(s) non reprise(s) : période non utilisée par ce cycle ou matière absente.`);

    // Identité / règles : reprises seulement si l'école n'a rien renseigné.
    const st = next.settings;
    const is = imported.settings || {};
    if (!st.school && is.school) st.school = is.school;
    if (!st.year && is.year) st.year = is.year;
    if (!state.classes.length) {
      // Première classe de l'école : on reprend aussi les règles du classeur (seuil, décisions, mentions).
      if (isFinite(is.threshold)) st.threshold = is.threshold;
      if (is.decisions) st.decisions = Object.assign({}, st.decisions, is.decisions);
      if (is.mentions) st.mentions = is.mentions;
      if (is.appreciations) st.appreciations = is.appreciations;
    }
    next.ui.classId = cls.id;
    return { state: normalizeState(next), warnings, classId: cls.id };
  }

  // ---------- matricules ----------
  /** Préfixe des matricules générés : les 2 derniers chiffres de l'année de début (« 2026-2027 » → « 26 »). */
  function matriculePrefix(state) {
    const m = /(\d{4})/.exec((state && state.settings && state.settings.year) || '');
    const y = m ? Number(m[1]) : new Date().getFullYear();
    return String(y % 100).padStart(2, '0');
  }

  /** Matricule inutilisé dans toute l'école, de la forme « 26-0001 » (numéro suivant le plus grand déjà utilisé). */
  function nextMatricule(state) {
    const prefix = matriculePrefix(state);
    const used = new Set();
    let max = 0;
    const re = new RegExp('^' + prefix + '-(\\d+)$');
    for (const st of state.students) {
      const m = String(st.matricule || '').trim();
      if (!m) continue;
      used.add(m.toLowerCase());
      const r = re.exec(m);
      if (r) max = Math.max(max, Number(r[1]));
    }
    let n = max + 1;
    let cand;
    do cand = prefix + '-' + String(n++).padStart(4, '0');
    while (used.has(cand.toLowerCase()));
    return cand;
  }

  /** Donne un matricule aux élèves qui n'en ont pas (de la classe, ou de toute l'école). Modifie `state`. Renvoie le nombre. */
  function assignMissingMatricules(state, classId) {
    let n = 0;
    for (const st of state.students) {
      if (classId && st.classId !== classId) continue;
      if (String(st.matricule || '').trim()) continue;
      st.matricule = nextMatricule(state);
      n++;
    }
    return n;
  }

  /** Vrai dès que l'école contient quelque chose (classes, élèves ou matières). */
  function hasData(state) {
    return !!(state && ((state.students && state.students.length) || (state.classes && state.classes.length) || (state.programs && state.programs.some((p) => p.subjects && p.subjects.length))));
  }

  return { SCHEMA_VERSION, MONTH_KEYS, hasData, uid, defaultSettings, defaultBulletin, defaultPrograms, defaultState, normalizeConfig, normalizeState, addImportedClass, nextMatricule, assignMissingMatricules };
});
