/* Démarrage, navigation, actions du menu natif, import/export transversaux. */
(function () {
  'use strict';
  const EC = window.EC;
  const app = EC.app;

  const NAV = [
    { group: 'Pilotage' },
    { id: 'dashboard', label: 'Tableau de bord', icon: 'home' },
    { group: 'Saisie' },
    { id: 'students', label: 'Élèves', icon: 'users' },
    { id: 'grades', label: 'Saisie des notes', icon: 'pencil' },
    { group: 'Résultats' },
    { id: 'results', label: 'Trimestres et année', icon: 'table' },
    { id: 'ranking', label: 'Classement', icon: 'trophy' },
    { id: 'card', label: 'Fiche élève', icon: 'card' },
    { id: 'bulletins', label: 'Bulletins de notes', icon: 'print' },
    { group: 'Administration' },
    { id: 'settings', label: 'Paramètres', icon: 'sliders' },
    { id: 'data', label: 'Données et sauvegardes', icon: 'database' },
    { id: 'help', label: 'Aide', icon: 'help' },
  ];

  function buildNav() {
    document.getElementById('nav').innerHTML = NAV.map((n) =>
      n.group
        ? `<div class="nav-group">${EC.esc(n.group)}</div>`
        : `<button type="button" class="nav-btn" data-nav="${n.id}">${EC.icon(n.icon)}<span>${EC.esc(n.label)}</span></button>`
    ).join('');
    document.getElementById('nav').addEventListener('click', (e) => {
      const b = e.target.closest('[data-nav]');
      if (b) EC.go(b.dataset.nav);
    });
  }

  let current = null;

  EC.go = (id) => {
    const view = EC.views[id];
    if (!view) return;
    if (current && current.destroy) current.destroy();
    current = view;
    app.ui.view = id;
    document.querySelectorAll('.nav-btn').forEach((b) => (b.dataset.nav === id ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    EC.refreshHeader();
    const root = document.getElementById('view');
    root.scrollTop = 0;
    root.innerHTML = '';
    view.render(root);
  };

  EC.refreshHeader = () => {
    const view = EC.views[app.ui.view];
    document.getElementById('pageTitle').textContent = view.title;
    document.getElementById('pageContext').textContent = EC.contextLine();
    document.title = `${view.title} — Ecolerr`;
    const act = document.getElementById('pageActions');
    act.innerHTML = view.actions ? view.actions() : '';
    if (view.bindActions) view.bindActions(act);
  };

  /** Recharge la vue courante (après import, restauration, etc.). */
  EC.rerender = () => EC.go(app.ui.view);

  // ---------- Excel ----------
  EC.importExcel = async () => {
    await EC.flush();
    const r = await EC.api.pickExcelImport();
    if (!r || !r.ok) return EC.reportError(r, 'Import impossible.');
    if (r.canceled) return;
    const rep = r.report;
    const months = Object.entries(rep.byMonth)
      .filter(([, n]) => n > 0)
      .map(([k, n]) => `${EC.esc(EC.Engine.PERIOD_BY_KEY[k].label)} : ${n}`)
      .join(' · ');
    const hasData = app.state.students.length > 0 || app.state.settings.subjects.length > 0;
    const LBL = { sexe: 'Sexe', naissance: 'Date de naissance', lieu: 'Lieu de naissance', parent: 'Parent / Tuteur', tel: 'Téléphone', obs: 'Observations' };
    const info = rep.info || {};
    const infoLine = Object.keys(LBL).map((k) => `${LBL[k]} : ${info[k] || 0}/${rep.students}`).join(' · ');
    const infoEmpty = rep.students > 0 && Object.keys(LBL).every((k) => !info[k]);
    const infoHtml = `<p class="muted">Informations trouvées — ${EC.esc(infoLine)}${infoEmpty ? '<br><b>Ce fichier ne contient aucune de ces informations (colonnes vides) :</b> vous pourrez les saisir dans « Élèves ».' : ''}</p>`;
    const warn = rep.warnings.length ? `<p><b>Avertissements</b></p><ul>${rep.warnings.map((w) => `<li>${EC.esc(w)}</li>`).join('')}</ul>` : '';
    const ok = await EC.confirm({
      title: 'Importer ce classeur ?',
      html: `<p>Fichier : <b>${EC.esc(r.file)}</b></p>
        <ul><li><b>${rep.students}</b> élève(s)</li><li><b>${rep.subjects}</b> matière(s)</li><li><b>${rep.grades}</b> note(s)${months ? ' — ' + months : ''}</li></ul>
        ${infoHtml}
        ${warn}
        ${hasData ? '<p><b>Les données actuelles seront remplacées.</b> Une sauvegarde automatique est créée juste avant, vous pourrez la restaurer.</p>' : ''}`,
      confirmText: 'Importer',
    });
    if (!ok) return;
    const rr = await EC.api.replaceState(r.state, 'import');
    if (!rr.ok) return EC.reportError(rr);
    rr.state.ui = rr.state.ui || { theme: 'system' };
    EC.setState(rr.state);
    EC.toast(`Import terminé : ${rep.students} élèves, ${rep.grades} notes.`, 'ok');
    EC.go('dashboard');
  };

  EC.exportExcel = async () => {
    await EC.flush();
    const r = await EC.api.exportExcel(app.ui.period || EC.defaultPeriod());
    if (!r.ok) return EC.reportError(r, 'Export impossible.');
    if (!r.canceled) EC.toast('Classeur exporté : ' + r.file, 'ok');
  };

  EC.printPdf = async (title, landscape) => {
    await EC.flush();
    const r = await EC.api.printPdf({ title, landscape: !!landscape });
    if (!r.ok) return EC.reportError(r, 'Impossible de créer le PDF.');
    if (!r.canceled) EC.toast('PDF enregistré : ' + r.file, 'ok');
  };

  EC.backupNow = async () => {
    await EC.flush();
    const r = await EC.api.createBackup();
    if (!r.ok) return EC.reportError(r, 'Sauvegarde impossible.');
    EC.toast('Sauvegarde créée : ' + r.name, 'ok');
    if (app.ui.view === 'data') EC.rerender();
  };

  // ---------- menu natif ----------
  function onMenu(action) {
    if (action.startsWith('goto:')) return EC.go(action.slice(5));
    if (action.startsWith('theme:')) return EC.setTheme(action.slice(6));
    if (action === 'import-excel') return EC.importExcel();
    if (action === 'export-excel') return EC.exportExcel();
    if (action === 'backup-now') return EC.backupNow();
    if (action === 'print-pdf') {
      const v = EC.views[app.ui.view];
      if (v.exportPdf) return v.exportPdf();
      return EC.printPdf(v.title, v.landscape);
    }
  }

  function banner(html, cls) {
    const b = document.getElementById('banner');
    b.innerHTML = `<div class="banner ${cls}"><div>${html}</div><button type="button" class="btn small">Compris</button></div>`;
    b.querySelector('button').addEventListener('click', () => (b.innerHTML = ''));
  }

  async function boot() {
    buildNav();
    const r = await EC.api.loadState();
    if (!r || !r.ok) {
      document.getElementById('view').innerHTML = `<div class="empty"><h2>Impossible de charger les données</h2><p>${EC.esc((r && r.error) || 'Erreur inconnue')}</p></div>`;
      return;
    }
    app.state = r.state;
    app.lastSaved = null;
    EC.applyTheme(r.state.ui.theme);
    EC.renderStatus();
    document.getElementById('themeBtn').addEventListener('click', () => {
      const dark = document.documentElement.dataset.theme === 'dark' || (document.documentElement.dataset.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      EC.setTheme(dark ? 'light' : 'dark');
    });
    document.getElementById('saveStatus').addEventListener('click', () => app.saveError && EC.saveNow());
    EC.api.onMenu(onMenu);

    if (r.recovered) {
      banner(
        `<b>Vos données ont été récupérées automatiquement</b> depuis la ${EC.esc(r.recovered.from)}, car le fichier principal était illisible (${EC.esc(r.recovered.reason || 'cause inconnue')}). Vérifiez vos dernières saisies.`,
        'warn'
      );
    }
    EC.go('dashboard');
    window.__ecolerrReady = true;
  }

  boot().catch((e) => {
    window.__ecolerrErrors.push(String((e && e.stack) || e));
    document.getElementById('view').innerHTML = `<div class="empty"><h2>Erreur de démarrage</h2><p>${EC.esc(String((e && e.message) || e))}</p></div>`;
  });
})();
