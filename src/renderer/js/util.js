/* Utilitaires d'interface : échappement HTML, formats français, icônes, notifications, dialogues. */
(function () {
  'use strict';
  const EC = (window.EC = window.EC || { views: {} });
  EC.Engine = window.EcolerrEngine;
  EC.Schema = window.EcolerrSchema;
  EC.Search = window.EcolerrSearch;

  // Erreurs JavaScript non gérées : journalisées pour l'auto-test, jamais fatales pour l'utilisateur.
  window.__ecolerrErrors = [];
  window.addEventListener('error', (e) => {
    window.__ecolerrErrors.push(String(e.message || e.error));
    EC.toast && EC.toast('Une erreur inattendue s\'est produite. Vos données ne sont pas affectées.', 'error');
  });
  window.addEventListener('unhandledrejection', (e) => {
    window.__ecolerrErrors.push(String((e.reason && e.reason.message) || e.reason));
    EC.toast && EC.toast('Une opération a échoué. Réessayez ; si le problème persiste, consultez le journal (menu Aide).', 'error');
  });

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  EC.esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);

  /** Nombre au format français (virgule décimale). */
  EC.fmt = (v, d = 2) => (v === null || v === undefined || v === '' || !isFinite(v) ? '' : Number(v).toFixed(d).replace('.', ','));
  /** Note : 12 → « 12 », 12.5 → « 12,5 ». */
  EC.fmtGrade = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','));
  EC.pct = (v) => (v === null || v === undefined ? '—' : (v * 100).toFixed(1).replace('.', ',') + ' %');

  EC.$ = (sel, root) => (root || document).querySelector(sel);
  EC.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  EC.debounce = (fn, ms) => {
    let t;
    const d = (...a) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...a), ms);
    };
    d.cancel = () => clearTimeout(t);
    return d;
  };

  const ICONS = {
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14.2c2.6.2 4.5 2 4.5 5.3"/>',
    pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/>',
    trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M12 14v4M8 20h8"/>',
    card: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="11" r="2.2"/><path d="M5.5 17c.5-2 2-3 3.5-3s3 1 3.5 3M14.5 9.5h4M14.5 13h4"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    database: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.6 2.6 0 1 1 3.6 2.4c-.8.4-1.1.9-1.1 1.8M12 17h.01"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    download: '<path d="M12 4v11M7 11l5 5 5-5M4 20h16"/>',
    upload: '<path d="M12 16V5M7 9l5-5 5 5M4 20h16"/>',
    print: '<path d="M7 9V3h10v6M7 17H4v-7h16v7h-3"/><rect x="7" y="14" width="10" height="7"/>',
    up: '<path d="M6 14l6-6 6 6"/>',
    down: '<path d="M6 10l6 6 6-6"/>',
    left: '<path d="M14 6l-6 6 6 6"/>',
    right: '<path d="M10 6l6 6-6 6"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    restore: '<path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5"/>',
    sort: '<path d="M4 6h10M4 12h7M4 18h4M17 5v14M14 16l3 3 3-3"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    school: '<path d="M3 10l9-6 9 6-9 6z"/><path d="M7 12.5V17c0 1 2.2 2.5 5 2.5s5-1.5 5-2.5v-4.5M21 10v6"/>',
  };
  EC.icon = (name, size = 18) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

  EC.toast = (message, type) => {
    const box = document.getElementById('toasts');
    if (!box) return;
    const t = document.createElement('div');
    t.className = 'toast ' + (type || '');
    t.textContent = message;
    box.appendChild(t);
    setTimeout(() => t.remove(), type === 'error' ? 8000 : 3800);
    while (box.children.length > 4) box.firstChild.remove();
  };

  /**
   * Boîte de dialogue modale. `buttons` : [{label, value, primary, danger}].
   * Retourne la valeur du bouton cliqué (undefined si Échap).
   */
  EC.modal = ({ title, html, buttons, collect }) =>
    new Promise((resolve) => {
      const dlg = document.getElementById('dlg');
      dlg.innerHTML = `<form method="dialog"><div class="dlg-body"><h2>${EC.esc(title)}</h2>${html || ''}</div><div class="dlg-foot"></div></form>`;
      const foot = dlg.querySelector('.dlg-foot');
      let result;
      let data;
      (buttons || [{ label: 'OK', value: true, primary: true }]).forEach((b) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn' + (b.primary ? ' primary' : '') + (b.danger ? ' danger solid' : '');
        btn.textContent = b.label;
        btn.addEventListener('click', () => {
          result = b.value;
          if (collect && b.value) data = collect(dlg);
          dlg.close();
        });
        foot.appendChild(btn);
      });
      dlg.addEventListener(
        'close',
        () => {
          dlg.innerHTML = '';
          resolve(collect ? { value: result, data } : result);
        },
        { once: true }
      );
      dlg.showModal();
      const focusBtn = foot.querySelector('.primary') || foot.lastElementChild;
      if (focusBtn) focusBtn.focus();
    });

  EC.confirm = async ({ title, message, html, confirmText, cancelText, danger }) => {
    const r = await EC.modal({
      title,
      html: html || `<p>${EC.esc(message)}</p>`,
      buttons: [
        { label: cancelText || 'Annuler', value: false },
        { label: confirmText || 'Confirmer', value: true, primary: !danger, danger: !!danger },
      ],
    });
    return r === true;
  };

  EC.alert = (title, message) => EC.modal({ title, html: `<p>${EC.esc(message)}</p>`, buttons: [{ label: 'Fermer', value: true, primary: true }] });

  /** Parse du presse-papiers (TSV Excel) en tableau de lignes. */
  EC.parseClipboard = (text) => {
    const rows = String(text || '')
      .replace(/\r/g, '')
      .split('\n');
    while (rows.length && rows[rows.length - 1] === '') rows.pop();
    return rows.map((r) => r.split('\t'));
  };

  EC.normName = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
})();
