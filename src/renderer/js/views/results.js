(function () {
  'use strict';
  const EC = window.EC;
  const E = EC.Engine;

  /** Onglets : compositions + note finale (maternelle, primaire) ; semestres + fin d'année (collège, lycée). */
  function tabsOf(model) {
    return model.model === 'compo3' ? model.periods : model.derived;
  }

  function hintFor(model, tab) {
    if (model.model === 'compo3') {
      return tab.key === 'final'
        ? 'Note finale = moyenne des moyennes des compositions déjà passées.'
        : 'Moyenne de la composition = notes des matières (pondérées par les coefficients) ; saisie dans « Saisie des notes ».';
    }
    if (tab.key === 'final') return 'Moyenne de fin d\'année = (semestre 1 + semestre 2) ÷ 2. Elle exige les deux semestres.';
    return tab.key === 's1'
      ? 'Semestre 1 = (2 × compo 1 [janvier] + moyenne d\'octobre, novembre et décembre) ÷ 3. Il exige la compo et les trois mois.'
      : 'Semestre 2 = (2 × compo 2 [juin] + moyenne de février, mars, avril et mai) ÷ 3. Il exige la compo et les quatre mois.';
  }

  EC.views.results = {
    title: 'Résultats',

    actions() {
      return `<button class="btn" data-act="print">${EC.icon('print')} Imprimer…</button>
        <button class="btn" data-act="pdf">${EC.icon('download')} Enregistrer en PDF</button>
        <button class="btn" data-act="xlsx">${EC.icon('download')} Exporter vers Excel</button>`;
    },
    bindActions(box) {
      const title = () => {
        const c = EC.cs();
        const m = EC.model();
        const t = tabsOf(m).find((x) => x.key === EC.app.ui.term) || tabsOf(m)[0];
        return `Résultats ${c ? c.settings.classe : ''} ${t.label}`;
      };
      const need = () => EC.cs() || (EC.toast('Créez d\'abord une classe.', 'error'), false);
      box.querySelector('[data-act="print"]').addEventListener('click', () => need() && EC.printNow(false));
      box.querySelector('[data-act="pdf"]').addEventListener('click', () => need() && EC.printPdf(title(), false));
      box.querySelector('[data-act="xlsx"]').addEventListener('click', () => {
        if (!need()) return;
        EC.app.ui.period = EC.app.ui.term;
        EC.exportExcel();
      });
    },

    render(root) {
      if (EC.needClass(root)) return;
      const st = EC.cs();
      const ui = EC.app.ui;
      const model = EC.model();
      const tabs = tabsOf(model);
      if (!tabs.some((t) => t.key === ui.term)) ui.term = tabs[tabs.length - 1].key;
      const tab = tabs.find((t) => t.key === ui.term);
      const res = EC.compute();
      const p = res.periods[tab.key];
      const order = ui.sortByRank ? E.meritOrder(res, tab.key) : res.list.map((e, i) => i);

      const colLabel = (k) => 'Moy. ' + model.byKey[k].short;
      const missing = res.list.length - p.counted;
      root.innerHTML = `
        <div class="print-title"><h2>Résultats — ${EC.esc(tab.label)}</h2><p>${EC.esc(EC.contextLine())}</p></div>
        <div class="toolbar no-print">
          <div class="tabs" role="tablist">${tabs.map((t) => `<button class="tab" role="tab" data-term="${t.key}" aria-selected="${t.key === tab.key}">${EC.esc(t.label)}</button>`).join('')}</div>
          <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="byRank" ${ui.sortByRank ? 'checked' : ''}> Ordre de mérite (par rang)</label>
          <span class="hint">Calcul automatique, rien à saisir. ${EC.esc(hintFor(model, tab))}</span>
        </div>
        ${missing > 0 && res.list.length ? `<p class="hint no-print" style="margin:0 0 8px">${missing} élève(s) sur ${res.list.length} sans moyenne pour cette période (notes manquantes).</p>` : ''}
        <div class="table-wrap fill">
          <table>
            <thead><tr><th class="sticky-1">N°</th><th style="min-width:90px">Matricule</th><th class="sticky-2" style="text-align:left">Nom et prénom</th><th style="width:56px">Sexe</th>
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
                      return `<tr><td class="sticky-1">${e.number}</td><td class="t mat-cell">${EC.esc(e.student.matricule)}</td><td class="sticky-2 t">${EC.esc(e.name)}</td><td class="c">${EC.esc(e.student.sexe)}</td>
                        ${tab.cols.map((k) => { const v = res.periods[k].avgs[i]; return `<td class="avg ${E.isNum(v) ? E.gradeBand(v, st.settings) : ''}">${EC.fmt(v)}</td>`; }).join('')}
                        <td class="avg ${band}">${has ? EC.fmt(avg) : ''}</td><td class="rk">${has ? p.ranks[i] : ''}</td>
                        <td class="t ${band}">${has ? EC.esc(p.mentions[i]) : ''}</td>
                        <td class="t ${has ? (avg >= st.settings.threshold ? 'dec-ok' : 'dec-ko') : ''}">${has ? EC.esc(p.decisions[i]) : ''}</td></tr>`;
                    })
                    .join('')
                : `<tr><td colspan="${8 + tab.cols.length}" class="empty-row">Aucun élève inscrit dans cette classe.</td></tr>`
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
