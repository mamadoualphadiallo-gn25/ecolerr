/*
 * Schéma des données d'Ecolerr : valeurs par défaut, validation et nettoyage.
 * Toute donnée qui entre dans l'application (fichier local, restauration, import Excel)
 * passe par normalizeState() : rien d'invalide n'atteint le disque ni l'interface.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine'));
  else root.EcolerrSchema = factory(root.EcolerrEngine);
})(typeof self !== 'undefined' ? self : this, function (Engine) {
  'use strict';

  const SCHEMA_VERSION = 1;
  const MONTH_KEYS = Engine.MONTHS.map((m) => m.key);

  function uid(prefix) {
    return (
      (prefix || 'id') +
      Date.now().toString(36).slice(-4) +
      Math.random().toString(36).slice(2, 8)
    );
  }

  function defaultSettings() {
    return {
      school: '',
      classe: '',
      year: '',
      teacher: '',
      threshold: 10,
      decisions: {
        periodPass: 'Admis(e)',
        periodFail: 'Ajourné(e)',
        annualPass: 'Passe en classe supérieure',
        annualFail: 'Redouble',
      },
      mentions: [
        { label: 'Insuffisant', min: 0 },
        { label: 'Passable', min: 10 },
        { label: 'Assez bien', min: 12 },
        { label: 'Bien', min: 14 },
        { label: 'Très bien', min: 16 },
        { label: 'Excellent', min: 18 },
      ],
      subjects: [],
      // Appréciations (par matière et générale) : mêmes principes que les mentions, modifiables.
      appreciations: [
        { label: 'Insuffisant', min: 0 },
        { label: 'Passable', min: 10 },
        { label: 'Assez bien', min: 12 },
        { label: 'Bien', min: 14 },
        { label: 'Très bien', min: 16 },
        { label: 'Excellent', min: 18 },
      ],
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

  function defaultState() {
    const now = new Date().toISOString();
    return {
      version: SCHEMA_VERSION,
      meta: { createdAt: now, updatedAt: now },
      settings: defaultSettings(),
      students: [],
      grades: {},
      ui: { theme: 'system' },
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

  /**
   * Valide et nettoie un état. Lance une Error (avec .userMessage en français) si le contenu
   * est inexploitable ; corrige silencieusement le reste (espaces, doublons d'identifiants…).
   */
  function normalizeState(raw) {
    if (!raw || typeof raw !== 'object') fail('Les données sont vides ou illisibles.');
    if (raw.version !== undefined && raw.version > SCHEMA_VERSION) {
      fail('Ces données proviennent d\'une version plus récente d\'Ecolerr. Mettez le logiciel à jour.');
    }
    const base = defaultSettings();
    const rs = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};

    const threshold = Number(rs.threshold);
    if (rs.threshold !== undefined && (!isFinite(threshold) || threshold < 0 || threshold > Engine.MAX_GRADE)) {
      fail('Le seuil de réussite doit être compris entre 0 et 20.');
    }

    const rd = rs.decisions && typeof rs.decisions === 'object' ? rs.decisions : {};
    const settings = {
      school: str(rs.school, 120),
      classe: str(rs.classe, 80),
      year: str(rs.year, 40),
      teacher: str(rs.teacher, 120),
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
      subjects: [],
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

    const rsub = rs.subjects === undefined ? [] : rs.subjects;
    if (!Array.isArray(rsub)) fail('La liste des matières est invalide.');
    if (rsub.length > Engine.MAX_SUBJECTS) fail(`Maximum ${Engine.MAX_SUBJECTS} matières.`);
    const subjectIds = new Set();
    rsub.forEach((s, i) => {
      const name = str(s && s.name, 60);
      if (!name) fail(`La matière n°${i + 1} n'a pas de nom.`);
      const coef = Number(s && s.coef);
      if (!isFinite(coef) || coef < 0 || coef > 100) fail(`Le coefficient de « ${name} » est invalide (0 à 100).`);
      let id = str(s && s.id, 40) || uid('m');
      while (subjectIds.has(id)) id = uid('m');
      subjectIds.add(id);
      settings.subjects.push({ id, name, coef });
    });

    const rst = raw.students === undefined ? [] : raw.students;
    if (!Array.isArray(rst)) fail('La liste des élèves est invalide.');
    if (rst.length > Engine.MAX_STUDENTS) fail(`Maximum ${Engine.MAX_STUDENTS} élèves.`);
    const studentIds = new Set();
    const students = rst.map((s) => {
      s = s || {};
      let id = str(s.id, 40) || uid('e');
      while (studentIds.has(id)) id = uid('e');
      studentIds.add(id);
      let sexe = str(s.sexe, 1).toUpperCase();
      if (sexe !== 'M' && sexe !== 'F') sexe = '';
      return {
        id,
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

    const grades = {};
    const rg = raw.grades && typeof raw.grades === 'object' ? raw.grades : {};
    for (const sid of Object.keys(rg)) {
      if (!studentIds.has(sid)) continue; // notes orphelines ignorées
      const byMonth = rg[sid];
      if (!byMonth || typeof byMonth !== 'object') continue;
      for (const mk of Object.keys(byMonth)) {
        if (!MONTH_KEYS.includes(mk)) continue;
        const bySub = byMonth[mk];
        if (!bySub || typeof bySub !== 'object') continue;
        for (const subId of Object.keys(bySub)) {
          if (!subjectIds.has(subId)) continue;
          const v = bySub[subId];
          if (v === null || v === '' || v === undefined) continue;
          if (typeof v !== 'number' || !isFinite(v) || v < 0 || v > Engine.MAX_GRADE) {
            fail(`Une note est invalide (« ${String(v).slice(0, 12)} ») : les notes doivent être comprises entre 0 et 20.`);
          }
          ((grades[sid] = grades[sid] || {})[mk] = grades[sid][mk] || {})[subId] = v;
        }
      }
    }

    const theme = raw.ui && ['system', 'light', 'dark'].includes(raw.ui.theme) ? raw.ui.theme : 'system';
    const now = new Date().toISOString();
    const rm = raw.meta && typeof raw.meta === 'object' ? raw.meta : {};
    return {
      version: SCHEMA_VERSION,
      meta: { createdAt: str(rm.createdAt, 40) || now, updatedAt: str(rm.updatedAt, 40) || now },
      settings,
      students,
      grades,
      ui: { theme },
    };
  }

  return { SCHEMA_VERSION, MONTH_KEYS, uid, defaultSettings, defaultBulletin, defaultState, normalizeState };
});
