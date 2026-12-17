(function () {
  'use strict';
  const EC = window.EC;
  const E = EC.Engine;

  EC.views.dashboard = {
    title: 'Tableau de bord',

    render(root) {
      const st = EC.app.state;
      const students = EC.activeStudents();

      if (!students.length && !st.settings.subjects.length) {
        root.innerHTML = `
          <div class="hero">
            <h2>Bienvenue dans Ecolerr</h2>
            <p>Gérez vos élèves, saisissez les notes mois par mois et obtenez automatiquement moyennes, rangs, mentions, classements et fiches de résultats.</p>
            <div class="row">
              <button class="btn primary" id="hImport">${EC.icon('upload')} Importer mon classeur Excel</button>
              <button class="btn" id="hStart">${EC.icon('sliders')} Commencer de zéro</button>
            </div>
          </div>
          <div class="grid-cards" style="margin-top:18px">
            <div class="card"><h2>1. Paramétrez la classe</h2><p class="lead">École, année, matières et coefficients, seuil de réussite et mentions.</p></div>
            <div class="card"><h2>2. Inscrivez les élèves</h2><p class="lead">Jusqu'à ${E.MAX_STUDENTS} élèves ; collez-les directement depuis Excel.</p></div>
            <div class="card"><h2>3. Saisissez les notes</h2><p class="lead">Tout se calcule en direct : moyenne, rang, mention, décision.</p></div>
          </div>`;
        root.querySelector('#hImport').addEventListener('click', EC.importExcel);
        root.querySelector('#hStart').addEventListener('click', () => EC.go('settings'));
        return;
      }

      const res = EC.compute();
      const key = EC.app.ui.period && res.periods[EC.app.ui.period] ? EC.app.ui.period : EC.defaultPeriod();
      EC.app.ui.period = key;
      const stats = E.classStats(st, res, key);
      const ranking = E.rankingList(res, key);
      const maxMention = Math.max(1, ...stats.mentions.map((m) => m.count));

      root.innerHTML = `
        <div class="toolbar no-print">
          <label class="field" style="grid-auto-flow:column;align-items:center;gap:8px"><span>Période affichée</span>
            <select id="period">${E.PERIODS.map((p) => `<option value="${p.key}" ${p.key === key ? 'selected' : ''}>${EC.esc(p.label)}</option>`).join('')}</select>
          </label>
        </div>
        <div class="tiles">
          <div class="tile"><div class="k">Élèves inscrits</div><div class="v">${stats.effectif}</div><div class="s">sur ${E.MAX_STUDENTS} possibles</div></div>
          <div class="tile"><div class="k">Moyenne de la classe</div><div class="v">${stats.mean === null ? '—' : EC.fmt(stats.mean)}</div><div class="s">${stats.classes} élève(s) classé(s)</div></div>
          <div class="tile"><div class="k">Taux de réussite</div><div class="v">${EC.pct(stats.successRate)}</div><div class="s">${stats.admis} admis · ${stats.ajournes} ajourné(s)</div></div>
          <div class="tile"><div class="k">Matières</div><div class="v">${st.settings.subjects.length}</div><div class="s">seuil de réussite : ${EC.fmt(st.settings.threshold, st.settings.threshold % 1 ? 2 : 0)}/20</div></div>
        </div>
        <div class="grid-cards">
          <div class="card">
            <h2>Avancement de la saisie</h2>
            <p class="lead">Part des notes saisies, mois par mois. Cliquez sur un mois pour le compléter.</p>
            <div class="month-grid">
              ${E.MONTHS.map((m) => {
                const f = EC.monthFill(m.key);
                return `<button type="button" class="month-chip" data-month="${m.key}"><b>${EC.esc(m.label)}</b><span class="p">${Math.round(f * 100)} %</span><span class="track"><span class="fill" style="width:${Math.round(f * 100)}%"></span></span></button>`;
              }).join('')}
            </div>
          </div>
          <div class="card">
            <h2>Répartition par mention — ${EC.esc(E.PERIOD_BY_KEY[key].label)}</h2>
            <p class="lead">Nombre d'élèves dans chaque tranche.</p>
            <div class="bars">
              ${stats.mentions.map((m) => `<div class="bar-row"><span>${EC.esc(m.label)}</span><span class="track"><span class="fill" style="width:${(m.count / maxMention) * 100}%"></span></span><span class="n">${m.count}</span></div>`).join('')}
            </div>
          </div>
          <div class="card">
            <h2>Meilleurs résultats — ${EC.esc(E.PERIOD_BY_KEY[key].label)}</h2>
            ${
              ranking.length
                ? `<ul class="list-plain">${ranking.slice(0, 5).map((r) => `<li><span><b>${r.rank}.</b> ${EC.esc(r.name)}</span><span class="badge ${r.avg >= st.settings.threshold ? 'ok' : 'bad'}">${EC.fmt(r.avg)}</span></li>`).join('')}</ul>`
                : '<p class="lead">Aucune moyenne pour cette période : saisissez des notes.</p>'
            }
          </div>
        </div>`;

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
