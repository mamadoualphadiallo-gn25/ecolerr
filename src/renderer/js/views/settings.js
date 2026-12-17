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

  /** Lit une image choisie par l'utilisateur et la réduit (PNG ; JPEG si le PNG reste trop lourd). */
  function readImage(file, maxDim) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('Aucun fichier.'));
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return reject(new Error('Format non pris en charge : choisissez une image PNG, JPEG ou WebP.'));
      if (file.size > 15 * 1024 * 1024) return reject(new Error('Image trop volumineuse (15 Mo maximum).'));
      const fr = new FileReader();
      fr.onerror = () => reject(new Error('Lecture du fichier impossible.'));
      fr.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Image illisible.'));
        img.onload = () => {
          const k = Math.min(1, maxDim / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * k));
          c.height = Math.max(1, Math.round(img.height * k));
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, c.width, c.height);
          let url = c.toDataURL('image/png');
          if (url.length > 1200000) {
            ctx.globalCompositeOperation = 'destination-over';
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, c.width, c.height);
            url = c.toDataURL('image/jpeg', 0.85);
          }
          resolve(url);
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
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
      const bl = s.bulletin;
      const bf = (label, key, ph) => `<label class="field"><span>${label}</span><input type="text" class="in" data-bl="${key}" value="${EC.esc(bl[key])}" placeholder="${EC.esc(ph || '')}" maxlength="100"></label>`;
      const img = (key, label, help, max) => `<div class="field"><span>${label}</span>
        <div style="height:96px;border:1px dashed var(--border-strong);border-radius:8px;display:grid;place-items:center;background:repeating-conic-gradient(var(--surface-2) 0 25%, var(--surface) 0 50%) 0 0/16px 16px">
          ${bl[key] ? `<img src="${bl[key]}" alt="${EC.esc(label)}" style="max-width:90%;max-height:88px">` : '<span class="hint">Aucune image</span>'}</div>
        <span class="hint">${help}</span>
        <div class="row" style="gap:6px"><button type="button" class="btn small" data-pick="${key}" data-max="${max}">${EC.icon('upload', 15)} Choisir…</button>
          <button type="button" class="btn small danger" data-clear="${key}" ${bl[key] ? '' : 'disabled'}>Retirer</button>
          <input type="file" accept="image/png,image/jpeg,image/webp" hidden data-file="${key}"></div></div>`;

      root.innerHTML = `
        <div class="stack" style="max-width:1100px">
          <div class="card">
            <h2>Identité de la classe</h2><p class="lead">Ces informations apparaissent en en-tête des classements, fiches et exports.</p>
            <div class="grid-cards" style="grid-template-columns:repeat(auto-fit,minmax(230px,1fr))">
              ${field('École', 'school', 'Nom de l\'établissement')}${field('Classe', 'classe', 'Ex. 6ème année')}${field('Année scolaire', 'year', 'Ex. 2026-2027', 40)}${field('Titulaire de la classe', 'teacher', 'M. / Mme …')}
            </div>
          </div>

          <div class="card">
            <h2>Bulletin de notes : en-tête, logo, cachet et signature</h2>
            <p class="lead">Ces informations figurent sur les bulletins imprimés (écran « Bulletins de notes »). Le nom de l'école est celui saisi plus haut.</p>
            <div class="grid-cards" style="grid-template-columns:repeat(auto-fit,minmax(230px,1fr))">
              ${bf('Pays', 'pays')}${bf('Devise nationale', 'devise')}${bf('Ministère (en-tête gauche)', 'ministere')}
              ${bf('IRE', 'ire', 'Ex. CONAKRY')}${bf('DEP / DCE', 'dep', 'Ex. nom de la direction')}${bf('Devise de l\'école', 'slogan', 'Ex. Excellence – Rigueur – Qualité')}
              ${bf('Ville (lieu de signature)', 'ville', 'Ex. Conakry')}${bf('Titre du signataire', 'signataire')}
              <label class="field"><span>Couleur de l'en-tête du tableau</span><input type="color" id="blColor" value="${EC.esc(bl.couleur)}" style="height:36px;padding:2px;width:100%"></label>
            </div>
            <div class="grid-cards" style="grid-template-columns:repeat(auto-fit,minmax(250px,1fr));margin-top:18px">
              ${img('logo', 'Logo de l\'école', 'Affiché en haut à droite du bulletin.', 400)}
              ${img('cachet', 'Cachet', 'Image du cachet (fond transparent ou blanc).', 500)}
              ${img('signature', 'Signature', 'Image de la signature du directeur.', 500)}
            </div>
            <p class="hint" style="margin-top:10px">Conseil : photographiez ou scannez le cachet et la signature sur papier blanc, puis choisissez le fichier ; le fond blanc devient transparent à l'impression. Vous pouvez choisir, au moment d'imprimer, de ne pas les faire apparaître.</p>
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
              <h2>Appréciations</h2><p class="lead">Texte affiché pour chaque matière et pour la moyenne générale sur les bulletins, selon la note (seuils croissants).</p>
              <table><thead><tr><th style="text-align:left">Appréciation</th><th style="width:110px">À partir de</th><th style="width:48px"></th></tr></thead>
              <tbody>${s.appreciations.map((m, i) => `<tr data-a="${i}"><td class="t"><input class="in" data-apr="label" value="${EC.esc(m.label)}" maxlength="40" aria-label="Appréciation"></td><td class="t"><input class="in" type="number" min="0" max="20" step="0.25" data-apr="min" value="${m.min}" aria-label="Seuil"></td><td class="c"><button class="btn small icon danger" data-arm ${s.appreciations.length <= 1 ? 'disabled' : ''} title="Supprimer">${EC.icon('trash', 15)}</button></td></tr>`).join('')}</tbody></table>
              <div class="row" style="margin-top:10px"><button class="btn" id="addApr" ${s.appreciations.length >= 12 ? 'disabled' : ''}>${EC.icon('plus')} Ajouter une appréciation</button></div>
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

      root.querySelectorAll('[data-bl]').forEach((el) => el.addEventListener('change', () => commit((d) => (d.bulletin[el.dataset.bl] = el.value))));
      root.querySelector('#blColor').addEventListener('change', (e) => commit((d) => (d.bulletin.couleur = e.target.value)));
      root.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => root.querySelector(`[data-file="${b.dataset.pick}"]`).click()));
      root.querySelectorAll('[data-file]').forEach((inp) =>
        inp.addEventListener('change', async () => {
          const key = inp.dataset.file;
          const max = Number(root.querySelector(`[data-pick="${key}"]`).dataset.max);
          try {
            const url = await readImage(inp.files[0], max);
            commit((d) => (d.bulletin[key] = url), { rerender: true });
          } catch (e) {
            EC.toast(e.message, 'error');
          }
          inp.value = '';
        })
      );
      root.querySelectorAll('[data-clear]').forEach((b) => b.addEventListener('click', () => commit((d) => (d.bulletin[b.dataset.clear] = ''), { rerender: true })));

      const abody = root.querySelectorAll('tbody')[2];
      abody.addEventListener('change', (e) => {
        const el = e.target.closest('[data-apr]');
        if (!el) return;
        const i = Number(el.closest('tr').dataset.a);
        commit((d) => (d.appreciations[i][el.dataset.apr] = el.dataset.apr === 'min' ? Number(el.value) : el.value));
      });
      abody.addEventListener('click', (e) => {
        const b = e.target.closest('[data-arm]');
        if (b) commit((d) => d.appreciations.splice(Number(b.closest('tr').dataset.a), 1), { rerender: true });
      });
      root.querySelector('#addApr').addEventListener('click', () => {
        const last = s.appreciations[s.appreciations.length - 1];
        commit((d) => d.appreciations.push({ label: 'Nouvelle appréciation', min: Math.min(20, (last ? last.min : 0) + 1) }), { rerender: true });
      });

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
