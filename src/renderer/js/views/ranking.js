(function () {
  'use strict';
  const EC = window.EC;
  const E = EC.Engine;

  EC.views.ranking = {
    title: 'Classement',

    actions() {
      return `<button class="btn" data-act="print">${EC.icon('print')} Imprimer…</button>
        <button class="btn" data-act="pdf">${EC.icon('download')} Enregistrer en PDF</button>
        <button class="btn" data-act="xlsx">${EC.icon('download')} Exporter vers Excel</button>`;
    },
    bindActions(box) {
      const need = () => EC.cs() || (EC.toast('Créez d\'abord une classe.', 'error'), false);
      const name = () => `Classement ${EC.cs().settings.classe} ${EC.model().byKey[EC.app.ui.period || EC.defaultPeriod()].label}`;
      box.querySelector('[data-act="print"]').addEventListener('click', () => need() && EC.printNow(false));
      box.querySelector('[data-act="pdf"]').addEventListener('click', () => need() && EC.printPdf(name(), false));
      box.querySelector('[data-act="xlsx"]').addEventListener('click', () => need() && EC.exportExcel());
    },

    render(root) {
      if (EC.needClass(root)) return;
      const st = EC.cs();
      const ui = EC.app.ui;
      const model = EC.model();
      const res = EC.compute();
      if (!ui.period || !res.periods[ui.period]) ui.period = EC.defaultPeriod();
      const key = ui.period;
      const label = model.byKey[key].label;
      const ranking = E.rankingList(res, key);
      const stats = E.classStats(st, res, key);
      const maxMention = Math.max(1, ...stats.mentions.map((m) => m.count));
      const g = (v) => (v === null ? '—' : EC.fmt(v));
      const matOf = new Map(st.students.map((x) => [x.id, x.matricule]));

      root.innerHTML = `
        <div class="print-title"><h2>Classement par ordre de mérite — ${EC.esc(label)}</h2><p>${EC.esc(EC.contextLine())}</p></div>
        <div class="toolbar no-print">
          <label class="field" style="grid-auto-flow:column;align-items:center;gap:8px"><span>Période</span>
            <select id="period">${model.periods.map((p) => `<option value="${p.key}" ${p.key === key ? 'selected' : ''}>${EC.esc(p.label)}</option>`).join('')}</select></label>
          <span class="hint">Les élèves à égalité partagent le même rang ; le rang suivant est sauté.</span>
        </div>
        <div class="split fill">
          <div class="table-wrap">
            <table>
              <thead><tr><th style="width:64px">Rang</th><th style="min-width:90px">Matricule</th><th style="text-align:left;min-width:240px">Nom et prénom</th><th style="width:60px">Sexe</th><th style="min-width:96px">Moyenne /20</th><th style="min-width:110px">Mention</th><th style="min-width:190px">Décision</th></tr></thead>
              <tbody>${
                ranking.length
                  ? ranking
                      .map((r) => `<tr class="${r.rank <= 3 ? 'rank-' + r.rank : ''}"><td class="rk">${r.rank}</td><td class="t mat-cell">${EC.esc(matOf.get(r.id) || '')}</td><td class="t">${EC.esc(r.name)}</td><td class="c">${EC.esc(r.sexe)}</td>
                        <td class="avg ${E.gradeBand(r.avg, st.settings)}">${EC.fmt(r.avg)}</td><td class="t ${E.gradeBand(r.avg, st.settings)}">${EC.esc(r.mention)}</td>
                        <td class="t ${r.avg >= st.settings.threshold ? 'dec-ok' : 'dec-ko'}">${EC.esc(r.decision)}</td></tr>`)
                      .join('')
                  : `<tr><td colspan="7" class="empty-row">Aucune moyenne pour « ${EC.esc(label)} ». Saisissez les notes de toutes les matières dans « Saisie des notes » (une moyenne exige toutes les notes).</td></tr>`
              }</tbody>
            </table>
          </div>
          <div class="card">
            <h2>Statistiques de la classe</h2>
            <dl class="stat-list">
              <dt>Effectif inscrit</dt><dd>${stats.effectif}</dd>
              <dt>Élèves classés</dt><dd>${stats.classes}</dd>
              <dt>Élèves sans note</dt><dd>${stats.sansNote}</dd>
              <dt>Moyenne de la classe</dt><dd>${g(stats.mean)}</dd>
              <dt>Moyenne la plus forte</dt><dd>${g(stats.max)}</dd>
              <dt>Moyenne la plus faible</dt><dd>${g(stats.min)}</dd>
              <dt>Médiane</dt><dd>${g(stats.median)}</dd>
              <dt>Écart-type</dt><dd>${g(stats.stdev)}</dd>
              <dt>Admis (≥ ${EC.fmt(st.settings.threshold, st.settings.threshold % 1 ? 2 : 0)})</dt><dd>${stats.admis}</dd>
              <dt>Ajournés</dt><dd>${stats.ajournes}</dd>
              <dt>Taux de réussite</dt><dd>${EC.pct(stats.successRate)}</dd>
            </dl>
            <div class="stat-title">Filles</div>
            <dl class="stat-list"><dt>Effectif classé</dt><dd>${stats.girls.count}</dd><dt>Moyenne</dt><dd>${g(stats.girls.mean)}</dd><dt>Taux de réussite</dt><dd>${EC.pct(stats.girls.successRate)}</dd></dl>
            <div class="stat-title">Garçons</div>
            <dl class="stat-list"><dt>Effectif classé</dt><dd>${stats.boys.count}</dd><dt>Moyenne</dt><dd>${g(stats.boys.mean)}</dd><dt>Taux de réussite</dt><dd>${EC.pct(stats.boys.successRate)}</dd></dl>
            <div class="stat-title">Répartition par mention</div>
            <div class="bars">${stats.mentions.map((m) => `<div class="bar-row"><span>${EC.esc(m.label)}</span><span class="track"><span class="fill" style="width:${(m.count / maxMention) * 100}%"></span></span><span class="n">${m.count}</span></div>`).join('')}</div>
          </div>
        </div>`;

      root.querySelector('#period').addEventListener('change', (e) => {
        ui.period = e.target.value;
        EC.rerender();
      });
    },
  };
})();
