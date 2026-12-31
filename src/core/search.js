/*
 * Recherche d'un élève par matricule ou par nom, dans toute l'école (toutes les classes).
 * Module pur (sans interface ni disque), utilisé par la barre de recherche et testé séparément.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EcolerrSearch = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Minuscules, sans accents, espaces multiples réduits. */
  function norm(s) {
    return String(s == null ? '' : s)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Forme « compacte » d'un matricule : sans espaces, tirets, points ni barres (« 26-0001 » ≈ « 260001 »). */
  function compact(s) {
    return norm(s).replace(/[\s\-_./]+/g, '');
  }

  /**
   * @returns {Array<{student, classe, score, exact:boolean}>} meilleurs résultats d'abord.
   *   100 matricule identique · 80 commence par · 60 contient · 40 nom/prénom (tous les mots) · 30 nom/prénom (début de mot)
   */
  function searchStudents(state, query, limit) {
    const q = norm(query);
    if (!q) return [];
    const qc = compact(query);
    const words = q.split(' ');
    const classes = new Map((state.classes || []).map((c, i) => [c.id, { cls: c, order: i }]));
    const out = [];
    for (const s of state.students || []) {
      const mc = compact(s.matricule);
      let score = 0;
      if (qc && mc) {
        if (mc === qc) score = 100;
        else if (mc.startsWith(qc)) score = 80;
        else if (mc.includes(qc)) score = 60;
      }
      if (!score) {
        const full = norm(`${s.nom} ${s.prenom}`);
        const rev = norm(`${s.prenom} ${s.nom}`);
        if (words.every((w) => full.includes(w) || rev.includes(w))) {
          const toks = full.split(' ');
          score = words.every((w) => toks.some((t) => t.startsWith(w))) ? 40 : 30;
        }
      }
      if (!score) continue;
      const c = classes.get(s.classId);
      out.push({ student: s, classe: c ? c.cls : null, score, exact: score === 100, _o: c ? c.order : 9999 });
    }
    out.sort((a, b) => b.score - a.score || a._o - b._o || norm(a.student.nom + a.student.prenom).localeCompare(norm(b.student.nom + b.student.prenom), 'fr'));
    return out.slice(0, limit || 30).map(({ _o, ...r }) => r);
  }

  return { norm, compact, searchStudents };
});
