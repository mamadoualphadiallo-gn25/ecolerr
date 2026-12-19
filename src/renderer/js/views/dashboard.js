(function () {
  'use strict';
  const EC = window.EC;
  const E = EC.Engine;

  /** Tableau de toutes les classes de l'école : effectif et dernier résultat disponible. */
  function overviewHtml() {
    const st = EC.app.state;
    const rows = st.classes.map((c) => {
      const cl = E.classState(st, c.id);
      const res = E.compute(cl);
      const periods = E.periodModel(cl.level).periods;
      let last = null;
      for (let i = periods.length - 1; i >= 0; i--) if (res.periods[periods[i].key].counted > 0) { last = periods[i]; break; }
      const stats = last ? E.classStats(cl, res, last.key) : null;
      return `<tr><td class="t"><b>${EC.esc(c.name)}</b></td><td class="t">${EC.esc(E.PROGRAM_BY_ID[c.programId].label)}</td><td class="c">${res.list.length}</td>
        <td class="t">${last ? EC.esc(last.label) : '—'}</td><td class="c">${stats && stats.mean !== null ? EC.fmt(stats.mean) : '—'}</td><td class="c">${stats ? EC.pct(stats.successRate) : '—'}</td>
        <td class="c"><button class="btn small" data-open-class="${c.id}">Ouvrir</button></td></tr>`;
    });
    return `<div class="card" style="margin-top:16px"><h2>Toutes les classes de l'école</h2>
      <div class="table-wrap" style="box-shadow:none"><table><thead><tr><th style="text-align:left">Classe</th><th style="text-align:left">Cycle</th><th>Élèves</th><th style="text-align:left">Dernier résultat</th><th>Moyenne</th><th>Réussite</th><th></th></tr></thead><tbody>${rows.join('')}</tbody></table></div></div>`;
  }

  EC.views.dashboard = {
    title: 'Tableau de bord',

    render(root) {
      const st0 = EC.app.state;
      if (!st0.classes.length) {
        root.innerHTML = `
          <div class="hero">
            <h2>Bienvenue dans Ecolerr</h2>
            <p>Gérez toute l'école : maternelle, primaire, collège et lycée. Chaque cycle a ses classes, ses matières, ses coefficients et sa méthode de calcul ; moyennes, rangs, classements et bulletins sont calculés automatiquement.</p>
            <div class="row">
              <button class="btn primary" id="hImport">${EC.icon('upload')} Importer mon classeur Excel</button>
              <button class="btn" id="hStart">${EC.icon('sliders')} Créer mes classes</button>
            </div>
          </div>
          <div class="grid-cards" style="margin-top:18px">
            <div class="card"><h2>1. Paramétrez l'école</h2><p class="lead">Dans Paramètres : l'école, puis pour chaque cycle ses classes, ses matières et leurs coefficients.</p></div>
            <div class="card"><h2>2. Inscrivez les élèves</h2><p class="lead">Jusqu'à ${E.MAX_STUDENTS} élèves par classe ; collez-les directement depuis Excel.</p></div>
            <div class="card"><h2>3. Saisissez les notes</h2><p class="lead">Tout se calcule en direct : moyenne, rang, mention, décision.</p></div>
          </div>`;
        root.querySelector('#hImport').addEventListener('click', EC.importExcel);
        root.querySelector('#hStart').addEventListener('click', () => EC.go('settings'));
        return;
      }

      const st = EC.cs();
      const model = EC.model();
      const res = EC.compute();
      const key = EC.app.ui.period && res.periods[EC.app.ui.period] ? EC.app.ui.period : EC.defaultPeriod();
      EC.app.ui.period = key;
      const periodLabel = model.byKey[key].label;
      const stats = E.classStats(st, res, key);
      const ranking = E.rankingList(res, key);
      const maxMention = Math.max(1, ...stats.mentions.map((m) => m.count));

      root.innerHTML = `
        <div class="toolbar no-print">
          <label class="field" style="grid-auto-flow:column;align-items:center;gap:8px"><span>Période affichée</span>
            <select id="period">${model.periods.map((p) => `<option value="${p.key}" ${p.key === key ? 'selected' : ''}>${EC.esc(p.label)}</option>`).join('')}</select>
          </label>
        </div>
        <div class="tiles">
          <div class="tile"><div class="k">Élèves inscrits</div><div class="v">${stats.effectif}</div><div class="s">${EC.esc(st.settings.classe)} · ${EC.esc(EC.programLabel(st.programMeta.id))}</div></div>
          <div class="tile"><div class="k">Moyenne de la classe</div><div class="v">${stats.mean === null ? '—' : EC.fmt(stats.mean)}</div><div class="s">${stats.classes} élève(s) classé(s)</div></div>
          <div class="tile"><div class="k">Taux de réussite</div><div class="v">${EC.pct(stats.successRate)}</div><div class="s">${stats.admis} admis · ${stats.ajournes} ajourné(s)</div></div>
          <div class="tile"><div class="k">Matières du cycle</div><div class="v">${st.settings.subjects.length}</div><div class="s">seuil de réussite : ${EC.fmt(st.settings.threshold, st.settings.threshold % 1 ? 2 : 0)}/20</div></div>
        </div>
        <div class="grid-cards">
          <div class="card">
            <h2>Avancement de la saisie</h2>
            <p class="lead">Part des notes saisies, ${model.model === 'compo3' ? 'composition par composition' : 'mois par mois'}. Cliquez pour compléter.</p>
            <div class="month-grid">
              ${model.entries.map((m) => {
                const f = EC.monthFill(m.key);
                return `<button type="button" class="month-chip" data-month="${m.key}"><b>${EC.esc(m.short)}</b><span class="p">${Math.round(f * 100)} %</span><span class="track"><span class="fill" style="width:${Math.round(f * 100)}%"></span></span></button>`;
              }).join('')}
            </div>
          </div>
          <div class="card">
            <h2>Répartition par mention — ${EC.esc(periodLabel)}</h2>
            <p class="lead">Nombre d'élèves dans chaque tranche.</p>
            <div class="bars">
              ${stats.mentions.map((m) => `<div class="bar-row"><span>${EC.esc(m.label)}</span><span class="track"><span class="fill" style="width:${(m.count / maxMention) * 100}%"></span></span><span class="n">${m.count}</span></div>`).join('')}
            </div>
          </div>
          <div class="card">
            <h2>Meilleurs résultats — ${EC.esc(periodLabel)}</h2>
            ${
              ranking.length
                ? `<ul class="list-plain">${ranking.slice(0, 5).map((r) => `<li><span><b>${r.rank}.</b> ${EC.esc(r.name)}</span><span class="badge ${r.avg >= st.settings.threshold ? 'ok' : 'bad'}">${EC.fmt(r.avg)}</span></li>`).join('')}</ul>`
                : '<p class="lead">Aucune moyenne pour cette période : saisissez des notes.</p>'
            }
          </div>
        </div>
        ${overviewHtml()}`;

      root.querySelectorAll('[data-open-class]').forEach((b) => b.addEventListener('click', () => { EC.setClass(b.dataset.openClass); EC.go('grades'); }));
      root.querySelector('#period').addEventListener('change', (e) => {
        EC.app.ui.period = e.target.value;
        EC.rerender();
      });
      root.querySelectorAll('[data-month]').forEach((b) =>
        b.addEventListener('click', () => {
          EC.app.ui.month = b.dataset.month;
          EC.go('grades');
        })
      );
    },
  };
})();
