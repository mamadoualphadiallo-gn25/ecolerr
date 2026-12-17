(function () {
  'use strict';
  const EC = window.EC;
  const E = EC.Engine;

  /**
   * Applique une modification aux paramètres après validation complète (mêmes règles que le stockage).
   * En cas d'erreur, rien n'est modifié et l'écran est réaffiché avec les valeurs d'origine.
   */
  function commit(mutator, { rerender = false } = {}) {
    const st = EC.app.state;
    const draft = JSON.parse(JSON.stringify(st.settings));
    try {
      mutator(draft);
      const norm = EC.Schema.normalizeState({ ...st, settings: draft, grades: {} });
      EC.mutate((s) => {
        s.settings = norm.settings;
      });
      EC.refreshHeader();
      if (rerender) EC.rerender();
      return true;
    } catch (e) {
      EC.toast(e.userMessage || e.message, 'error');
      EC.rerender();
      return false;
    }
  }

  EC.views.settings = {
    title: 'Paramètres',

    render(root) {
      const st = EC.app.state;
      const s = st.settings;
      const sub = s.subjects;
      const field = (label, key, ph, max) => `<label class="field"><span>${label}</span><input type="text" class="in" data-set="${key}" value="${EC.esc(s[key])}" placeholder="${ph}" maxlength="${max || 120}"></label>`;
      const dec = (label, key) => `<label class="field"><span>${label}</span><input type="text" class="in" data-dec="${key}" value="${EC.esc(s.decisions[key])}" maxlength="80"></label>`;
      const theme = st.ui.theme;

      root.innerHTML = `
        <div class="stack" style="max-width:1100px">
          <div class="card">
            <h2>Identité de la classe</h2><p class="lead">Ces informations apparaissent en en-tête des classements, fiches et exports.</p>
            <div class="grid-cards" style="grid-template-columns:repeat(auto-fit,minmax(230px,1fr))">
              ${field('École', 'school', 'Nom de l\'établissement')}${field('Classe', 'classe', 'Ex. 6ème année')}${field('Année scolaire', 'year', 'Ex. 2026-2027', 40)}${field('Titulaire de la classe', 'teacher', 'M. / Mme …')}
            </div>
          </div>

          <div class="card">
            <h2>Matières et coefficients <span class="badge">${sub.length} / ${E.MAX_SUBJECTS}</span></h2>
            <p class="lead">Moyenne = Σ(note × coefficient) ÷ Σ(coefficients des matières notées). Un coefficient 0 désactive la matière dans les calculs.</p>
            <div class="table-wrap" style="box-shadow:none"><table>
              <thead><tr><th style="width:46px">N°</th><th style="text-align:left">Matière</th><th style="width:120px">Coefficient</th><th style="width:150px">Actions</th></tr></thead>
              <tbody>${
                sub.length
                  ? sub
                      .map(
                        (x, i) => `<tr data-i="${i}"><td class="c">${i + 1}</td><td class="t"><input class="in" data-sub="name" value="${EC.esc(x.name)}" maxlength="60" aria-label="Nom de la matière"></td>
                        <td class="t"><input class="in" type="number" min="0" max="100" step="0.5" data-sub="coef" value="${x.coef}" aria-label="Coefficient"></td>
                        <td class="c"><button class="btn small icon" data-up title="Monter" ${i === 0 ? 'disabled' : ''}>${EC.icon('up', 15)}</button>
                          <button class="btn small icon" data-down title="Descendre" ${i === sub.length - 1 ? 'disabled' : ''}>${EC.icon('down', 15)}</button>
                          <button class="btn small icon danger" data-rm title="Supprimer la matière">${EC.icon('trash', 15)}</button></td></tr>`
                      )
                      .join('')
                  : '<tr><td colspan="4" class="empty-row">Aucune matière : ajoutez-en au moins une pour pouvoir saisir des notes.</td></tr>'
              }</tbody></table></div>
            <div class="row" style="margin-top:12px"><button class="btn primary" id="addSub" ${sub.length >= E.MAX_SUBJECTS ? 'disabled' : ''}>${EC.icon('plus')} Ajouter une matière</button>
              <span class="hint">Total des coefficients : <b>${EC.fmtGrade(sub.reduce((a, x) => a + x.coef, 0))}</b></span></div>
          </div>

          <div class="grid-cards">
            <div class="card">
              <h2>Règles de décision</h2><p class="lead">Une moyenne supérieure ou égale au seuil est « réussie ».</p>
              <div class="stack" style="gap:10px">
                <label class="field"><span>Seuil de réussite (moyenne /20)</span><input type="number" class="in" min="0" max="20" step="0.25" id="thr" value="${s.threshold}"></label>
                ${dec('Mois / trimestre — moyenne ≥ seuil', 'periodPass')}${dec('Mois / trimestre — moyenne < seuil', 'periodFail')}
                ${dec('Année — moyenne ≥ seuil', 'annualPass')}${dec('Année — moyenne < seuil', 'annualFail')}
              </div>
            </div>
            <div class="card">
              <h2>Mentions</h2><p class="lead">Seuils strictement croissants : une mention s'applique « à partir de » sa moyenne. Les 3ᵉ, 4ᵉ et 5ᵉ lignes déterminent aussi les couleurs (assez bien / bien / très bien).</p>
              <table><thead><tr><th style="text-align:left">Mention</th><th style="width:110px">À partir de</th><th style="width:48px"></th></tr></thead>
              <tbody>${s.mentions.map((m, i) => `<tr data-m="${i}"><td class="t"><input class="in" data-men="label" value="${EC.esc(m.label)}" maxlength="40" aria-label="Nom de la mention"></td><td class="t"><input class="in" type="number" min="0" max="20" step="0.25" data-men="min" value="${m.min}" aria-label="Seuil"></td><td class="c"><button class="btn small icon danger" data-mrm ${s.mentions.length <= 1 ? 'disabled' : ''} title="Supprimer">${EC.icon('trash', 15)}</button></td></tr>`).join('')}</tbody></table>
              <div class="row" style="margin-top:10px"><button class="btn" id="addMen" ${s.mentions.length >= 12 ? 'disabled' : ''}>${EC.icon('plus')} Ajouter une mention</button></div>
            </div>
            <div class="card">
              <h2>Apparence</h2><p class="lead">Thème de l'application.</p>
              <div class="tabs" role="radiogroup" aria-label="Thème">
                ${[['system', 'Système'], ['light', 'Clair'], ['dark', 'Sombre']].map(([k, l]) => `<button class="tab" role="radio" data-theme-set="${k}" aria-selected="${theme === k}">${l}</button>`).join('')}
              </div>
            </div>
          </div>
        </div>`;

      root.querySelectorAll('[data-set]').forEach((el) => el.addEventListener('change', () => commit((d) => (d[el.dataset.set] = el.value))));
      root.querySelectorAll('[data-dec]').forEach((el) => el.addEventListener('change', () => commit((d) => (d.decisions[el.dataset.dec] = el.value))));
      root.querySelector('#thr').addEventListener('change', (e) => commit((d) => (d.threshold = Number(e.target.value))));

      const tbody = root.querySelector('tbody');
      tbody.addEventListener('change', (e) => {
        const el = e.target.closest('[data-sub]');
        if (!el) return;
        const i = Number(el.closest('tr').dataset.i);
        commit((d) => {
          d.subjects[i][el.dataset.sub] = el.dataset.sub === 'coef' ? Number(el.value) : el.value;
        }, { rerender: el.dataset.sub === 'coef' });
      });
      tbody.addEventListener('click', async (e) => {
        const tr = e.target.closest('tr[data-i]');
        if (!tr) return;
        const i = Number(tr.dataset.i);
        if (e.target.closest('[data-up]')) commit((d) => d.subjects.splice(i - 1, 0, d.subjects.splice(i, 1)[0]), { rerender: true });
        else if (e.target.closest('[data-down]')) commit((d) => d.subjects.splice(i + 1, 0, d.subjects.splice(i, 1)[0]), { rerender: true });
        else if (e.target.closest('[data-rm]')) {
          const subject = sub[i];
          const n = Object.values(EC.app.state.grades).reduce((a, byMonth) => a + Object.values(byMonth).filter((g) => g[subject.id] !== undefined).length, 0);
          const ok = await EC.confirm({
            title: `Supprimer « ${subject.name} » ?`,
            message: n ? `Les notes saisies dans cette matière (${n} mois-élèves concernés) seront définitivement supprimées et les moyennes recalculées.` : 'Cette matière n\'a pas encore de notes.',
            confirmText: 'Supprimer',
            danger: true,
          });
          if (!ok) return;
          const id = subject.id;
          if (commit((d) => d.subjects.splice(i, 1), { rerender: false })) {
            EC.mutate((x) => {
              for (const sid of Object.keys(x.grades)) {
                for (const mk of Object.keys(x.grades[sid])) delete x.grades[sid][mk][id];
              }
            });
            EC.rerender();
          }
        }
      });
      root.querySelector('#addSub').addEventListener('click', () =>
        commit((d) => d.subjects.push({ id: EC.Schema.uid('m'), name: 'Nouvelle matière', coef: 1 }), { rerender: true })
      );

      const mbody = root.querySelectorAll('tbody')[1];
      mbody.addEventListener('change', (e) => {
        const el = e.target.closest('[data-men]');
        if (!el) return;
        const i = Number(el.closest('tr').dataset.m);
        commit((d) => (d.mentions[i][el.dataset.men] = el.dataset.men === 'min' ? Number(el.value) : el.value));
      });
      mbody.addEventListener('click', (e) => {
        const b = e.target.closest('[data-mrm]');
        if (b) commit((d) => d.mentions.splice(Number(b.closest('tr').dataset.m), 1), { rerender: true });
      });
      root.querySelector('#addMen').addEventListener('click', () => {
        const last = s.mentions[s.mentions.length - 1];
        commit((d) => d.mentions.push({ label: 'Nouvelle mention', min: Math.min(20, (last ? last.min : 0) + 1) }), { rerender: true });
      });

      root.querySelectorAll('[data-theme-set]').forEach((b) =>
        b.addEventListener('click', () => {
          EC.setTheme(b.dataset.themeSet);
          root.querySelectorAll('[data-theme-set]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
        })
      );
    },
  };
})();
