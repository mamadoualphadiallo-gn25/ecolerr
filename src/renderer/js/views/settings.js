(function () {
  'use strict';
  const EC = window.EC;
  const E = EC.Engine;

  /**
   * Applique une modification à la configuration (école, cycles, classes) après validation complète
   * (mêmes règles que le stockage). `after(state)` s'exécute dans la même opération (suppression d'élèves…).
   * En cas d'erreur, rien n'est modifié et l'écran est réaffiché avec les valeurs d'origine.
   */
  function commit(mutator, { rerender = false, after } = {}) {
    const st = EC.app.state;
    const draft = JSON.parse(JSON.stringify({ settings: st.settings, programs: st.programs, classes: st.classes }));
    try {
      mutator(draft);
      const norm = EC.Schema.normalizeConfig(draft);
      EC.mutate((s) => {
        s.settings = norm.settings;
        s.programs = norm.programs;
        s.classes = norm.classes;
        if (after) after(s);
        if (!s.classes.some((c) => c.id === s.ui.classId)) s.ui.classId = s.classes.length ? s.classes[0].id : '';
      });
      EC.renderClassSwitch();
      EC.refreshHeader();
      if (rerender) EC.rerender();
      return true;
    } catch (e) {
      EC.toast(e.userMessage || e.message, 'error');
      EC.rerender();
      return false;
    }
  }

  /** Après suppression d'une classe : on oublie l'élève et la période choisis. */
  function app_resetClassUi() {
    const ui = EC.app.ui;
    ui.studentId = null;
    ui.period = null;
    ui.month = null;
    ui.term = null;
    ui.bl = null;
  }

  const METHOD = {
    compo3: `<b>Trois compositions par an</b> : Compo 1 = décembre, Compo 2 = mars, Compo 3 = juin.<br>
      Moyenne d'une compo = somme des notes (× coefficients) ÷ total des coefficients.<br>
      Note finale = somme des moyennes des compos ÷ nombre de compos passées.`,
    semestres: `<b>Une moyenne par mois</b>, d'octobre à juin : janvier = Compo 1, juin = Compo 2.<br>
      Semestre 1 = (2 × Compo 1 + moyenne d'octobre, novembre, décembre) ÷ 3.<br>
      Semestre 2 = (2 × Compo 2 + moyenne de février, mars, avril, mai) ÷ 3.<br>
      Moyenne de fin d'année = (Semestre 1 + Semestre 2) ÷ 2.<br>
      Chaque élève doit avoir une note dans chaque matière pour chaque mois.`,
  };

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
      const ui = EC.app.ui;
      if (!E.PROGRAM_BY_ID[ui.settingsProgram]) ui.settingsProgram = (EC.cs() && EC.cs().programMeta.id) || 'primaire';
      const meta = E.PROGRAM_BY_ID[ui.settingsProgram];
      const program = st.programs.find((p) => p.id === meta.id);
      const sub = program.subjects;
      const classes = st.classes.filter((c) => c.programId === meta.id);
      const effectif = (id) => st.students.filter((x) => x.classId === id).length;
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
            <h2>Identité de l'école</h2><p class="lead">Ces informations apparaissent en en-tête des classements, fiches, bulletins et exports.</p>
            <div class="grid-cards" style="grid-template-columns:repeat(auto-fit,minmax(230px,1fr))">
              ${field('École', 'school', 'Nom de l\'établissement')}${field('Année scolaire', 'year', 'Ex. 2026-2027', 40)}
            </div>
          </div>

          <div class="card">
            <h2>Cycles, classes et matières</h2>
            <p class="lead">Choisissez un cycle : ses matières et leurs coefficients s'appliquent automatiquement à <b>toutes ses classes</b>. Le lycée a trois options, chacune avec ses propres matières.</p>
            <div class="tabs" role="tablist" id="progTabs">${E.PROGRAMS.map((p) => `<button class="tab" role="tab" data-prog="${p.id}" aria-selected="${p.id === meta.id}">${EC.esc(p.short)}</button>`).join('')}</div>
            <p class="hint" style="margin:12px 0 0;line-height:1.6">${METHOD[E.LEVELS[meta.level].model === 'compo3' ? 'compo3' : 'semestres']}</p>
          </div>

          <div class="card">
            <h2>Classes — ${EC.esc(meta.label)} <span class="badge">${classes.length}</span></h2>
            <div class="table-wrap" style="box-shadow:none"><table>
              <thead><tr><th style="width:46px">N°</th><th style="text-align:left">Nom de la classe</th><th style="text-align:left">Titulaire</th><th style="width:90px">Élèves</th><th style="width:70px"></th></tr></thead>
              <tbody id="clsBody">${
                classes.length
                  ? classes.map((c, i) => `<tr data-c="${c.id}"><td class="c">${i + 1}</td><td class="t"><input class="in" data-cls="name" value="${EC.esc(c.name)}" maxlength="60" aria-label="Nom de la classe"></td>
                      <td class="t"><input class="in" data-cls="teacher" value="${EC.esc(c.teacher)}" maxlength="120" placeholder="M. / Mme …" aria-label="Titulaire"></td>
                      <td class="c">${effectif(c.id)}</td>
                      <td class="c"><button class="btn small icon danger" data-crm title="Supprimer la classe">${EC.icon('trash', 15)}</button></td></tr>`).join('')
                  : '<tr><td colspan="5" class="empty-row">Aucune classe dans ce cycle. Ajoutez-en une (ex. « 7ème Année A »).</td></tr>'
              }</tbody></table></div>
            <div class="row" style="margin-top:12px"><button class="btn primary" id="addCls" ${st.classes.length >= E.MAX_CLASSES ? 'disabled' : ''}>${EC.icon('plus')} Ajouter une classe</button></div>
          </div>

          <div class="card">
            <h2>Matières et coefficients — ${EC.esc(meta.label)} <span class="badge">${sub.length} / ${E.MAX_SUBJECTS}</span></h2>
            <p class="lead">Ces matières sont communes à toutes les classes de ce cycle. Un coefficient 0 désactive la matière dans les calculs.</p>
            <label style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><input type="checkbox" id="weighted" ${program.weighted ? 'checked' : ''}> Pondérer la moyenne par les coefficients <span class="hint">(décoché : somme des notes ÷ nombre de matières)</span></label>
            <div class="table-wrap" style="box-shadow:none"><table>
              <thead><tr><th style="width:46px">N°</th><th style="text-align:left">Matière</th><th style="width:120px">Coefficient</th><th style="width:150px">Actions</th></tr></thead>
              <tbody id="subBody">${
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

          <div class="grid-cards">
            <div class="card">
              <h2>Règles de décision</h2><p class="lead">Une moyenne supérieure ou égale au seuil est « réussie ».</p>
              <div class="stack" style="gap:10px">
                <label class="field"><span>Seuil de réussite (moyenne /20)</span><input type="number" class="in" min="0" max="20" step="0.25" id="thr" value="${s.threshold}"></label>
                ${dec('Mois / compo / semestre — moyenne ≥ seuil', 'periodPass')}${dec('Mois / compo / semestre — moyenne < seuil', 'periodFail')}
                ${dec('Année — moyenne ≥ seuil', 'annualPass')}${dec('Année — moyenne < seuil', 'annualFail')}
              </div>
            </div>
            <div class="card">
              <h2>Mentions</h2><p class="lead">Seuils strictement croissants : une mention s'applique « à partir de » sa moyenne. Les 3ᵉ, 4ᵉ et 5ᵉ lignes déterminent aussi les couleurs (assez bien / bien / très bien).</p>
              <table><thead><tr><th style="text-align:left">Mention</th><th style="width:110px">À partir de</th><th style="width:48px"></th></tr></thead>
              <tbody id="menBody">${s.mentions.map((m, i) => `<tr data-m="${i}"><td class="t"><input class="in" data-men="label" value="${EC.esc(m.label)}" maxlength="40" aria-label="Nom de la mention"></td><td class="t"><input class="in" type="number" min="0" max="20" step="0.25" data-men="min" value="${m.min}" aria-label="Seuil"></td><td class="c"><button class="btn small icon danger" data-mrm ${s.mentions.length <= 1 ? 'disabled' : ''} title="Supprimer">${EC.icon('trash', 15)}</button></td></tr>`).join('')}</tbody></table>
              <div class="row" style="margin-top:10px"><button class="btn" id="addMen" ${s.mentions.length >= 12 ? 'disabled' : ''}>${EC.icon('plus')} Ajouter une mention</button></div>
            </div>
            <div class="card">
              <h2>Appréciations</h2><p class="lead">Texte affiché pour chaque matière et pour la moyenne générale sur les bulletins, selon la note (seuils croissants).</p>
              <table><thead><tr><th style="text-align:left">Appréciation</th><th style="width:110px">À partir de</th><th style="width:48px"></th></tr></thead>
              <tbody id="aprBody">${s.appreciations.map((m, i) => `<tr data-a="${i}"><td class="t"><input class="in" data-apr="label" value="${EC.esc(m.label)}" maxlength="40" aria-label="Appréciation"></td><td class="t"><input class="in" type="number" min="0" max="20" step="0.25" data-apr="min" value="${m.min}" aria-label="Seuil"></td><td class="c"><button class="btn small icon danger" data-arm ${s.appreciations.length <= 1 ? 'disabled' : ''} title="Supprimer">${EC.icon('trash', 15)}</button></td></tr>`).join('')}</tbody></table>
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

      root.querySelectorAll('[data-set]').forEach((el) => el.addEventListener('change', () => commit((d) => (d.settings[el.dataset.set] = el.value))));
      root.querySelectorAll('[data-dec]').forEach((el) => el.addEventListener('change', () => commit((d) => (d.settings.decisions[el.dataset.dec] = el.value))));
      root.querySelector('#thr').addEventListener('change', (e) => commit((d) => (d.settings.threshold = Number(e.target.value))));

      root.querySelector('#progTabs').addEventListener('click', (e) => {
        const b = e.target.closest('[data-prog]');
        if (!b) return;
        ui.settingsProgram = b.dataset.prog;
        EC.rerender();
      });
      const prog = (d) => d.programs.find((p) => p.id === meta.id);

      // ----- classes -----
      const cbody = root.querySelector('#clsBody');
      cbody.addEventListener('change', (e) => {
        const el = e.target.closest('[data-cls]');
        if (!el) return;
        const id = el.closest('tr').dataset.c;
        commit((d) => (d.classes.find((c) => c.id === id)[el.dataset.cls] = el.value));
      });
      cbody.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-crm]');
        if (!b) return;
        const id = b.closest('tr').dataset.c;
        const cls = st.classes.find((c) => c.id === id);
        const n = effectif(id);
        const ok = await EC.confirm({
          title: `Supprimer la classe « ${cls.name} » ?`,
          message: n ? `Les ${n} élève(s) de cette classe et toutes leurs notes seront définitivement supprimés. Pensez à faire une sauvegarde (Données et sauvegardes) ou à exporter la classe avant.` : 'Cette classe est vide.',
          confirmText: 'Supprimer',
          danger: true,
        });
        if (!ok) return;
        commit((d) => (d.classes = d.classes.filter((c) => c.id !== id)), {
          rerender: true,
          after: (x) => {
            const gone = new Set(x.students.filter((y) => y.classId === id).map((y) => y.id));
            x.students = x.students.filter((y) => y.classId !== id);
            gone.forEach((sid) => delete x.grades[sid]);
            app_resetClassUi();
          },
        });
      });
      root.querySelector('#addCls').addEventListener('click', () => {
        const id = EC.Schema.uid('c');
        const n = classes.length + 1;
        const first = !st.classes.length;
        commit((d) => d.classes.push({ id, name: meta.level === 'lycee' || meta.level === 'college' ? `Classe ${n} (${meta.short})` : `Classe ${n}`, programId: meta.id, teacher: '' }), {
          rerender: true,
          after: (x) => (x.ui.classId = first ? id : x.ui.classId),
        });
      });

      // ----- matières du cycle -----
      root.querySelector('#weighted').addEventListener('change', (e) => commit((d) => (prog(d).weighted = e.target.checked), { rerender: true }));
      const tbody = root.querySelector('#subBody');
      tbody.addEventListener('change', (e) => {
        const el = e.target.closest('[data-sub]');
        if (!el) return;
        const i = Number(el.closest('tr').dataset.i);
        commit((d) => {
          prog(d).subjects[i][el.dataset.sub] = el.dataset.sub === 'coef' ? Number(el.value) : el.value;
        }, { rerender: el.dataset.sub === 'coef' });
      });
      tbody.addEventListener('click', async (e) => {
        const tr = e.target.closest('tr[data-i]');
        if (!tr) return;
        const i = Number(tr.dataset.i);
        if (e.target.closest('[data-up]')) commit((d) => prog(d).subjects.splice(i - 1, 0, prog(d).subjects.splice(i, 1)[0]), { rerender: true });
        else if (e.target.closest('[data-down]')) commit((d) => prog(d).subjects.splice(i + 1, 0, prog(d).subjects.splice(i, 1)[0]), { rerender: true });
        else if (e.target.closest('[data-rm]')) {
          const subject = sub[i];
          const n = Object.values(EC.app.state.grades).reduce((a, byMonth) => a + Object.values(byMonth).filter((g) => g[subject.id] !== undefined).length, 0);
          const ok = await EC.confirm({
            title: `Supprimer « ${subject.name} » ?`,
            message: n ? `Cette matière disparaît de toutes les classes du cycle « ${meta.label} » et ses notes (${n} saisie(s) mois-élèves) seront définitivement supprimées ; les moyennes sont recalculées.` : 'Cette matière n\'a pas encore de notes.',
            confirmText: 'Supprimer',
            danger: true,
          });
          if (!ok) return;
          const id = subject.id;
          commit((d) => prog(d).subjects.splice(i, 1), {
            rerender: true,
            after: (x) => {
              for (const sid of Object.keys(x.grades)) for (const mk of Object.keys(x.grades[sid])) delete x.grades[sid][mk][id];
            },
          });
        }
      });
      root.querySelector('#addSub').addEventListener('click', () =>
        commit((d) => prog(d).subjects.push({ id: EC.Schema.uid('m'), name: 'Nouvelle matière', coef: 1 }), { rerender: true })
      );

      root.querySelectorAll('[data-bl]').forEach((el) => el.addEventListener('change', () => commit((d) => (d.settings.bulletin[el.dataset.bl] = el.value))));
      root.querySelector('#blColor').addEventListener('change', (e) => commit((d) => (d.settings.bulletin.couleur = e.target.value)));
      root.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => root.querySelector(`[data-file="${b.dataset.pick}"]`).click()));
      root.querySelectorAll('[data-file]').forEach((inp) =>
        inp.addEventListener('change', async () => {
          const key = inp.dataset.file;
          const max = Number(root.querySelector(`[data-pick="${key}"]`).dataset.max);
          try {
            const url = await readImage(inp.files[0], max);
            commit((d) => (d.settings.bulletin[key] = url), { rerender: true });
          } catch (e) {
            EC.toast(e.message, 'error');
          }
          inp.value = '';
        })
      );
      root.querySelectorAll('[data-clear]').forEach((b) => b.addEventListener('click', () => commit((d) => (d.settings.bulletin[b.dataset.clear] = ''), { rerender: true })));

      const abody = root.querySelector('#aprBody');
      abody.addEventListener('change', (e) => {
        const el = e.target.closest('[data-apr]');
        if (!el) return;
        const i = Number(el.closest('tr').dataset.a);
        commit((d) => (d.settings.appreciations[i][el.dataset.apr] = el.dataset.apr === 'min' ? Number(el.value) : el.value));
      });
      abody.addEventListener('click', (e) => {
        const b = e.target.closest('[data-arm]');
        if (b) commit((d) => d.settings.appreciations.splice(Number(b.closest('tr').dataset.a), 1), { rerender: true });
      });
      root.querySelector('#addApr').addEventListener('click', () => {
        const last = s.appreciations[s.appreciations.length - 1];
        commit((d) => d.settings.appreciations.push({ label: 'Nouvelle appréciation', min: Math.min(20, (last ? last.min : 0) + 1) }), { rerender: true });
      });

      const mbody = root.querySelector('#menBody');
      mbody.addEventListener('change', (e) => {
        const el = e.target.closest('[data-men]');
        if (!el) return;
        const i = Number(el.closest('tr').dataset.m);
        commit((d) => (d.settings.mentions[i][el.dataset.men] = el.dataset.men === 'min' ? Number(el.value) : el.value));
      });
      mbody.addEventListener('click', (e) => {
        const b = e.target.closest('[data-mrm]');
        if (b) commit((d) => d.settings.mentions.splice(Number(b.closest('tr').dataset.m), 1), { rerender: true });
      });
      root.querySelector('#addMen').addEventListener('click', () => {
        const last = s.mentions[s.mentions.length - 1];
        commit((d) => d.settings.mentions.push({ label: 'Nouvelle mention', min: Math.min(20, (last ? last.min : 0) + 1) }), { rerender: true });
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
