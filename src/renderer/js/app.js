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
    { id: 'results', label: 'Résultats', icon: 'table' },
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

  // ---------- Liste des classes (barre latérale) ----------
  EC.renderClassSwitch = () => {
    const sel = document.getElementById('classSel');
    if (!sel || !app.state) return;
    const E = EC.Engine;
    const classes = app.state.classes;
    if (!classes.length) {
      sel.innerHTML = '<option value="">Aucune classe</option>';
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    const cur = EC.classId();
    sel.innerHTML = E.PROGRAMS.map((p) => {
      const list = classes.filter((c) => c.programId === p.id);
      return list.length ? `<optgroup label="${EC.esc(p.label)}">${list.map((c) => `<option value="${c.id}" ${c.id === cur ? 'selected' : ''}>${EC.esc(c.name)}</option>`).join('')}</optgroup>` : '';
    }).join('');
  };

  // ---------- Excel ----------
  /** Importe un classeur « NOTE… » comme NOUVELLE classe : les autres classes ne sont jamais touchées. */
  EC.importExcel = async () => {
    await EC.flush();
    const r = await EC.api.pickExcelImport();
    if (!r || !r.ok) return EC.reportError(r, 'Import impossible.');
    if (r.canceled) return;
    const rep = r.report;
    const E = EC.Engine;
    const months = Object.entries(rep.byMonth)
      .filter(([, n]) => n > 0)
      .map(([k, n]) => `${EC.esc(E.MONTHS.find((m) => m.key === k).label)} : ${n}`)
      .join(' · ');
    const LBL = { sexe: 'Sexe', naissance: 'Date de naissance', lieu: 'Lieu de naissance', parent: 'Parent / Tuteur', tel: 'Téléphone', obs: 'Observations' };
    const info = rep.info || {};
    const infoLine = Object.keys(LBL).map((k) => `${LBL[k]} : ${info[k] || 0}/${rep.students}`).join(' · ');
    const infoEmpty = rep.students > 0 && Object.keys(LBL).every((k) => !info[k]);
    const infoHtml = `<p class="muted">Informations trouvées — ${EC.esc(infoLine)}${infoEmpty ? '<br><b>Ce fichier ne contient aucune de ces informations (colonnes vides) :</b> vous pourrez les saisir dans « Élèves ».' : ''}</p>`;
    const warn = rep.warnings.length ? `<p><b>Avertissements</b></p><ul>${rep.warnings.map((w) => `<li>${EC.esc(w)}</li>`).join('')}</ul>` : '';
    const out = await EC.modal({
      title: 'Importer ce classeur comme nouvelle classe ?',
      html: `<p>Fichier : <b>${EC.esc(r.file)}</b></p>
        <ul><li><b>${rep.students}</b> élève(s)</li><li><b>${rep.subjects}</b> matière(s)</li><li><b>${rep.grades}</b> note(s)${months ? ' — ' + months : ''}</li></ul>
        ${infoHtml}${warn}
        <div class="grid-cards" style="grid-template-columns:1fr 1fr;margin-top:10px">
          <label class="field"><span>Cycle de la nouvelle classe</span><select id="impProg">${E.PROGRAMS.map((p) => `<option value="${p.id}" ${p.id === 'primaire' ? 'selected' : ''}>${EC.esc(p.label)}</option>`).join('')}</select></label>
          <label class="field"><span>Nom de la classe</span><input type="text" class="in" id="impName" maxlength="60" value="${EC.esc(r.data.className)}"></label>
        </div>
        <p class="hint">Les autres classes ne sont pas modifiées. Une sauvegarde automatique est créée juste avant l'import. Les notes d'un mois que le cycle n'utilise pas (par exemple octobre au primaire) ne sont pas reprises.</p>`,
      buttons: [{ label: 'Annuler', value: false }, { label: 'Importer', value: true, primary: true }],
      collect: (dlg) => ({ programId: dlg.querySelector('#impProg').value, className: dlg.querySelector('#impName').value }),
    });
    if (!out || out.value !== true) return;
    let added;
    try {
      added = EC.Schema.addImportedClass(app.state, r.data, out.data);
    } catch (e) {
      return EC.toast(e.userMessage || e.message, 'error');
    }
    const rr = await EC.api.replaceState(added.state, 'import');
    if (!rr.ok) return EC.reportError(rr);
    EC.setState(rr.state);
    EC.toast(`Classe « ${out.data.className} » importée : ${rep.students} élèves, ${rep.grades} notes.`, 'ok');
    if (added.warnings.length) EC.toast(added.warnings.join(' '), 'error');
    EC.go('dashboard');
  };

  /** Exporte la classe affichée (élèves, périodes, classement) vers un classeur Excel. */
  EC.exportExcel = async () => {
    await EC.flush();
    if (!EC.cs()) return EC.toast('Créez d\'abord une classe : il n\'y a rien à exporter.', 'error');
    const r = await EC.api.exportExcel({ classId: EC.classId(), period: app.ui.period || EC.defaultPeriod() });
    if (!r.ok) return EC.reportError(r, 'Export impossible.');
    if (!r.canceled) EC.toast('Classeur exporté : ' + r.file, 'ok');
  };

  /** Exporte TOUTE l'école sous forme de tables à plat (Excel ou JSON) pour une autre base de données. */
  EC.exportSchool = async (format) => {
    await EC.flush();
    if (!app.state.classes.length) return EC.toast('Créez d\'abord une classe : il n\'y a rien à exporter.', 'error');
    const r = await EC.api.exportSchool({ format });
    if (!r.ok) return EC.reportError(r, 'Export impossible.');
    if (!r.canceled) EC.toast(`Export de l'école enregistré : ${r.file} (${r.counts.students} élèves, ${r.counts.grades} notes).`, 'ok');
  };

  EC.printPdf = async (title, landscape) => {
    await EC.flush();
    const r = await EC.api.printPdf({ title, landscape: !!landscape });
    if (!r.ok) return EC.reportError(r, 'Impossible de créer le PDF.');
    if (!r.canceled) EC.toast('PDF enregistré : ' + r.file, 'ok');
  };

  /** Imprime l'écran affiché (boîte de dialogue d'impression de Windows). */
  EC.printNow = async (landscape) => {
    await EC.flush();
    const r = await EC.api.printDialog({ landscape: !!landscape });
    if (!r.ok) return EC.reportError(r, 'Impression impossible.');
    if (!r.canceled) EC.toast('Envoyé à l\'imprimante.', 'ok');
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
    if (action === 'export-school-xlsx') return EC.exportSchool('xlsx');
    if (action === 'export-school-json') return EC.exportSchool('json');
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
    EC.renderClassSwitch();
    document.getElementById('classSel').addEventListener('change', (e) => EC.setClass(e.target.value));
    EC.initSearch();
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
