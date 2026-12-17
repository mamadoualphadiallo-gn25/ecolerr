/* Noyau de l'interface : état, calcul mis en cache, enregistrement différé et garanti. */
(function () {
  'use strict';
  const EC = window.EC;
  const E = EC.Engine;

  const app = (EC.app = {
    state: null,
    results: null,
    rev: 0,
    savedRev: 0,
    saving: false,
    saveError: null,
    lastSaved: null,
    ui: {
      view: 'dashboard',
      month: null, // mois affiché dans « Saisie des notes »
      term: 't1', // onglet de « Résultats »
      period: null, // période du « Classement »
      studentId: null, // élève de la « Fiche »
      filter: '',
      sortByRank: false,
    },
  });

  EC.api = window.ecolerr;

  /** Résultats calculés (mis en cache jusqu'à la prochaine modification). */
  EC.compute = () => {
    if (!app.results) app.results = E.compute(app.state);
    return app.results;
  };

  EC.activeStudents = () => app.state.students.filter(E.isActiveStudent);

  // ---------- indicateur d'enregistrement ----------
  function renderStatus() {
    const el = document.getElementById('saveStatus');
    if (!el) return;
    let state = 'saved';
    let text = 'Enregistré';
    if (app.saveError) {
      state = 'error';
      text = 'Échec de l\'enregistrement — cliquer pour réessayer';
    } else if (app.saving || app.rev !== app.savedRev) {
      state = 'saving';
      text = 'Enregistrement…';
    } else if (app.lastSaved) {
      text = 'Enregistré à ' + app.lastSaved.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    }
    el.dataset.state = state;
    el.innerHTML = `<span>${EC.esc(text)}</span>`;
    el.title = app.saveError || '';
  }
  EC.renderStatus = renderStatus;

  const scheduleSave = EC.debounce(() => EC.saveNow(), 600);

  /** Enregistre immédiatement ce qui est en attente. Résout quand c'est écrit (ou en échec). */
  EC.saveNow = async () => {
    scheduleSave.cancel();
    if (app.rev === app.savedRev && !app.saveError) return true;
    if (app.saving) return false;
    const rev = app.rev;
    app.saving = true;
    renderStatus();
    let ok = false;
    try {
      const r = await EC.api.saveState(app.state);
      if (r && r.ok) {
        ok = true;
        app.savedRev = rev;
        app.saveError = null;
        app.lastSaved = new Date();
      } else {
        app.saveError = (r && r.error) || 'Enregistrement impossible.';
      }
    } catch (e) {
      app.saveError = String((e && e.message) || e);
    }
    app.saving = false;
    renderStatus();
    if (!ok) {
      EC.toast('Vos dernières modifications n\'ont pas pu être enregistrées : ' + app.saveError, 'error');
      setTimeout(() => EC.saveNow(), 8000); // nouvel essai automatique
    } else if (app.rev !== app.savedRev) {
      scheduleSave();
    }
    return ok;
  };

  /** Applique une modification à l'état puis planifie l'enregistrement. */
  EC.mutate = (fn) => {
    fn(app.state);
    app.rev++;
    app.results = null;
    renderStatus();
    scheduleSave();
  };

  /** Remplace tout l'état (import, restauration) par une version déjà enregistrée côté principal. */
  EC.setState = (state) => {
    app.state = state;
    app.results = null;
    app.rev = app.savedRev = 0;
    app.saveError = null;
    app.lastSaved = new Date();
    app.ui.studentId = null;
    app.ui.period = null;
    app.ui.month = null;
    EC.applyTheme(state.ui.theme);
    renderStatus();
  };

  EC.applyTheme = (theme) => {
    document.documentElement.dataset.theme = theme;
    const btn = document.getElementById('themeBtn');
    if (btn) {
      const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      btn.innerHTML = EC.icon(dark ? 'sun' : 'moon', 18);
      btn.setAttribute('aria-label', dark ? 'Passer en thème clair' : 'Passer en thème sombre');
    }
    EC.api.setTheme(theme);
  };

  EC.setTheme = (theme) => {
    EC.mutate((s) => (s.ui.theme = theme));
    EC.applyTheme(theme);
  };

  // ---------- aides communes aux vues ----------
  EC.settings = () => app.state.settings;

  /** Période (mois) par défaut : le dernier mois qui contient au moins une note, sinon octobre. */
  EC.defaultMonth = () => {
    let last = null;
    for (const m of E.MONTHS) {
      const has = Object.values(app.state.grades).some((g) => g[m.key] && Object.keys(g[m.key]).length);
      if (has) last = m.key;
    }
    return last || 'oct';
  };

  /** Période par défaut : le dernier mois qui contient des notes, sinon la première période disponible. */
  EC.defaultPeriod = () => {
    const res = EC.compute();
    const m = EC.defaultMonth();
    if (res.periods[m].counted > 0) return m;
    for (const k of ['final', 't3', 't2', 't1']) if (res.periods[k].counted > 0) return k;
    return m;
  };

  /** Pourcentage de cases remplies pour un mois (notes saisies / élèves × matières comptées). */
  EC.monthFill = (monthKey) => {
    const subs = app.state.settings.subjects.filter((s) => s.coef > 0);
    const studs = EC.activeStudents();
    const total = subs.length * studs.length;
    if (!total) return 0;
    let n = 0;
    for (const st of studs) {
      const g = app.state.grades[st.id] && app.state.grades[st.id][monthKey];
      if (!g) continue;
      for (const sub of subs) if (E.isNum(g[sub.id])) n++;
    }
    return n / total;
  };

  EC.setGrade = (studentId, monthKey, subjectId, value) => {
    EC.mutate((s) => {
      if (value === null) {
        const g = s.grades[studentId] && s.grades[studentId][monthKey];
        if (g) {
          delete g[subjectId];
          if (!Object.keys(g).length) delete s.grades[studentId][monthKey];
          if (!Object.keys(s.grades[studentId]).length) delete s.grades[studentId];
        }
      } else {
        const byStudent = (s.grades[studentId] = s.grades[studentId] || {});
        (byStudent[monthKey] = byStudent[monthKey] || {})[subjectId] = value;
      }
    });
  };

  /** Page de contexte affichée sous le titre. */
  EC.contextLine = () => {
    const s = app.state.settings;
    const parts = [s.school, s.classe, s.year && 'Année ' + s.year].filter(Boolean);
    return parts.join('  ·  ') || 'Renseignez l\'école et la classe dans Paramètres';
  };

  /** Démarre un export/impression : s'assure que tout est enregistré avant. */
  EC.flush = () => EC.saveNow();

  /** Affiche l'erreur renvoyée par le processus principal. */
  EC.reportError = (r, fallback) => {
    EC.toast((r && r.error) || fallback || 'Opération impossible.', 'error');
  };

  // Vidage du tampon à la fermeture de la fenêtre.
  EC.api.onFlush(async () => {
    try {
      await EC.saveNow();
    } finally {
      EC.api.flushDone();
    }
  });
  window.addEventListener('beforeunload', () => {
    if (app.rev !== app.savedRev) EC.api.saveState(app.state);
  });
})();
