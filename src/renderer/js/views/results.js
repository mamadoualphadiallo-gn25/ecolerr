(function () {
  'use strict';
  const EC = window.EC;
  const E = EC.Engine;

  const TABS = [
    ...E.TERMS.map((t) => ({ key: t.key, label: t.label, cols: t.months })),
    { key: 'final', label: 'Note finale (année)', cols: E.TERMS.map((t) => t.key) },
  ];

  EC.views.results = {
    title: 'Trimestres et année',

    actions() {
      return `<button class="btn" data-act="pdf">${EC.icon('print')} Enregistrer en PDF</button>
        <button class="btn" data-act="xlsx">${EC.icon('download')} Exporter vers Excel</button>`;
    },
    bindActions(box) {
      box.querySelector('[data-act="pdf"]').addEventListener('click', () => EC.printPdf('Résultats ' + E.PERIOD_BY_KEY[EC.app.ui.term].label, false));
      box.querySelector('[data-act="xlsx"]').addEventListener('click', () => {
        EC.app.ui.period = EC.app.ui.term;
        EC.exportExcel();
      });
    },

    render(root) {
      const st = EC.app.state;
      const ui = EC.app.ui;
      if (!TABS.some((t) => t.key === ui.term)) ui.term = 't1';
      const tab = TABS.find((t) => t.key === ui.term);
      const res = EC.compute();
      const p = res.periods[tab.key];
      const order = res.list.map((e, i) => i);
      if (ui.sortByRank) order.sort((a, b) => (p.ranks[a] === null) - (p.ranks[b] === null) || p.ranks[a] - p.ranks[b] || a - b);

      const colLabel = (k) => 'Moy. ' + E.PERIOD_BY_KEY[k].label;
      root.innerHTML = `
        <div class="print-title"><h2>Résultats — ${EC.esc(tab.label)}</h2><p>${EC.esc(EC.contextLine())}</p></div>
        <div class="toolbar no-print">
          <div class="tabs" role="tablist">${TABS.map((t) => `<button class="tab" role="tab" data-term="${t.key}" aria-selected="${t.key === tab.key}">${EC.esc(t.label)}</button>`).join('')}</div>
          <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="byRank" ${ui.sortByRank ? 'checked' : ''}> Trier par rang</label>
          <span class="hint">Calcul automatique, rien à saisir. ${tab.key === 'final' ? 'Moyenne annuelle = moyenne des trimestres disponibles.' : 'Moyenne du trimestre = moyenne des moyennes mensuelles disponibles.'}</span>
        </div>
        <div class="table-wrap fill">
          <table>
            <thead><tr><th class="sticky-1">N°</th><th class="sticky-2" style="text-align:left">Nom et prénom</th><th style="width:56px">Sexe</th>
              ${tab.cols.map((k) => `<th style="min-width:96px">${EC.esc(colLabel(k))}</th>`).join('')}
              <th style="min-width:96px">Moyenne /20</th><th style="width:60px">Rang</th><th style="min-width:110px">Mention</th><th style="min-width:200px">Décision</th></tr></thead>
            <tbody>${
              res.list.length
                ? order
                    .map((i) => {
                      const e = res.list[i];
                      const avg = p.avgs[i];
                      const has = E.isNum(avg);
                      const band = has ? E.gradeBand(avg, st.settings) : '';
                      return `<tr><td class="sticky-1">${e.number}</td><td class="sticky-2 t">${EC.esc(e.name)}</td><td class="c">${EC.esc(e.student.sexe)}</td>
                        ${tab.cols.map((k) => { const v = res.periods[k].avgs[i]; return `<td class="avg ${E.isNum(v) ? E.gradeBand(v, st.settings) : ''}">${EC.fmt(v)}</td>`; }).join('')}
                        <td class="avg ${band}">${has ? EC.fmt(avg) : ''}</td><td class="rk">${has ? p.ranks[i] : ''}</td>
                        <td class="t ${band}">${has ? EC.esc(p.mentions[i]) : ''}</td>
                        <td class="t ${has ? (avg >= st.settings.threshold ? 'dec-ok' : 'dec-ko') : ''}">${has ? EC.esc(p.decisions[i]) : ''}</td></tr>`;
                    })
                    .join('')
                : `<tr><td colspan="${7 + tab.cols.length}" class="empty-row">Aucun élève inscrit.</td></tr>`
            }</tbody>
          </table>
        </div>`;

      root.querySelector('.tabs').addEventListener('click', (e) => {
        const b = e.target.closest('[data-term]');
        if (!b) return;
        ui.term = b.dataset.term;
        EC.rerender();
      });
      root.querySelector('#byRank').addEventListener('change', (e) => {
        ui.sortByRank = e.target.checked;
        EC.rerender();
      });
    },
  };
})();
