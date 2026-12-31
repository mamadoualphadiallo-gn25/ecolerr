/* Noyau de l'interface : état, calcul mis en cache, enregistrement différé et garanti. */
(function () {
  'use strict';
  const EC = window.EC;
  const E = EC.Engine;

  const app = (EC.app = {
    state: null,
    results: null,
    csCache: null,
    rev: 0,
    savedRev: 0,
    saving: false,
    saveError: null,
    lastSaved: null,
    ui: {
      view: 'dashboard',
      month: null, // période affichée dans « Saisie des notes »
      term: null, // onglet de « Résultats »
      period: null, // période du « Classement »
      studentId: null, // élève de la « Fiche »
      filter: '',
      sortByRank: true, // résultats en ordre de mérite par défaut
      settingsProgram: null, // cycle affiché dans « Paramètres » (null = celui de la classe active)
    },
  });

  EC.api = window.ecolerr;

  /** Identifiant de la classe affichée (la première si la mémorisée n'existe plus), ou '' s'il n'y a aucune classe. */
  EC.classId = () => {
    const st = app.state;
    if (!st || !st.classes.length) return '';
    return st.classes.some((c) => c.id === st.ui.classId) ? st.ui.classId : st.classes[0].id;
  };

  /** Vue de la classe affichée : { settings (école + cycle + classe), students, grades, level… } ou null. */
  EC.cs = () => {
    const id = EC.classId();
    if (!id) return null;
    if (!app.csCache || app.csCache.id !== id) app.csCache = { id, value: E.classState(app.state, id) };
    return app.csCache.value;
  };

  /** Modèle de périodes de la classe affichée (mois, compos, semestres…). */
  EC.model = () => {
    const c = EC.cs();
    return c ? E.periodModel(c.level) : null;
  };

  /** Résultats calculés de la classe affichée (mis en cache jusqu'à la prochaine modification). */
  EC.compute = () => {
    const c = EC.cs();
    if (!c) return null;
    if (!app.results) app.results = E.compute(c);
    return app.results;
  };

  EC.activeStudents = () => {
    const c = EC.cs();
    return c ? c.students.filter(E.isActiveStudent) : [];
  };

  /** Texte de présentation d'un cycle : « Primaire », « Lycée SM »… */
  EC.programLabel = (programId) => (E.PROGRAM_BY_ID[programId] ? E.PROGRAM_BY_ID[programId].short : '');

  /** Affiche « aucune classe » à la place de l'écran et renvoie true s'il n'y a pas de classe. */
  EC.needClass = (root) => {
    if (EC.cs()) return false;
    root.innerHTML = `<div class="card empty"><h2>Aucune classe</h2><p>Créez d'abord une classe dans un cycle (maternelle, primaire, collège ou lycée) : ses matières et leurs coefficients s'appliquent automatiquement à toutes les classes du cycle.</p>
      <div class="row"><button class="btn primary" data-go="settings">Créer une classe</button></div></div>`;
    root.querySelector('[data-go]').addEventListener('click', () => EC.go('settings'));
    return true;
  };

  /** Change la classe affichée : les choix propres à l'ancienne classe (élève, période) sont réinitialisés. */
  EC.setClass = (id) => {
    if (!app.state.classes.some((c) => c.id === id) || id === EC.classId()) return;
    EC.mutate((s) => (s.ui.classId = id));
    app.ui.studentId = null;
    app.ui.period = null;
    app.ui.month = null;
    app.ui.term = null;
    app.ui.bl = null;
    EC.renderClassSwitch();
    EC.rerender();
  };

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
    app.csCache = null;
    renderStatus();
    scheduleSave();
  };

  /** Remplace tout l'état (import, restauration) par une version déjà enregistrée côté principal. */
  EC.setState = (state) => {
    app.state = state;
    app.results = null;
    app.csCache = null;
    app.ui.bl = null;
    app.ui.term = null;
    app.rev = app.savedRev = 0;
    app.saveError = null;
    app.lastSaved = new Date();
    app.ui.studentId = null;
    app.ui.period = null;
    app.ui.month = null;
    EC.applyTheme(state.ui.theme);
    renderStatus();
    if (EC.renderClassSwitch) EC.renderClassSwitch();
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
  EC.settings = () => (EC.cs() ? EC.cs().settings : app.state.settings);

  /** Période de saisie par défaut : la dernière qui contient au moins une note, sinon la première. */
  EC.defaultMonth = () => {
    const m = EC.model();
    const c = EC.cs();
    if (!m || !c) return null;
    let last = null;
    for (const p of m.entries) {
      const has = c.students.some((s) => app.state.grades[s.id] && app.state.grades[s.id][p.key] && Object.keys(app.state.grades[s.id][p.key]).length);
      if (has) last = p.key;
    }
    return last || m.entries[0].key;
  };

  /** Période par défaut : la dernière période de saisie avec des moyennes, sinon la dernière période calculée qui en a. */
  EC.defaultPeriod = () => {
    const res = EC.compute();
    const m = EC.model();
    if (!res || !m) return null;
    const mo = EC.defaultMonth();
    if (res.periods[mo].counted > 0) return mo;
    for (const p of m.derived.slice().reverse()) if (res.periods[p.key].counted > 0) return p.key;
    return mo;
  };

  /** Part de cases remplies pour une période de saisie (notes saisies / élèves × matières comptées). */
  EC.monthFill = (key) => {
    const c = EC.cs();
    if (!c) return 0;
    const subs = c.settings.subjects.filter((s) => s.coef > 0);
    const studs = EC.activeStudents();
    const total = subs.length * studs.length;
    if (!total) return 0;
    let n = 0;
    for (const st of studs) {
      const g = app.state.grades[st.id] && app.state.grades[st.id][key];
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

  /** Ligne de contexte sous le titre : école · classe (cycle) · année. */
  EC.contextLine = () => {
    const st = app.state.settings;
    const c = EC.cs();
    const parts = [st.school, c && `${c.settings.classe} (${EC.programLabel(c.programMeta.id)})`, st.year && 'Année ' + st.year].filter(Boolean);
    return parts.join('  ·  ') || 'Renseignez l\'école et créez une classe dans Paramètres';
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
