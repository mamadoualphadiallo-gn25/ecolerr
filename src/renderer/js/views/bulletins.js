(function () {
  'use strict';
  const EC = window.EC;
  const E = EC.Engine;

  const PREVIEW_MAX = 3;

  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /** Bulletins à produire selon les options choisies. */
  function selection() {
    const ui = EC.app.ui.bl;
    const st = EC.cs();
    const res = EC.compute();
    let ids;
    if (ui.mode === 'one') ids = ui.studentId && res.position.has(ui.studentId) ? [ui.studentId] : [];
    else {
      const p = res.periods[ui.period];
      // Ordre de mérite par défaut : rang 1 en premier, élèves sans moyenne à la fin.
      let order = ui.order === 'list' ? res.list.map((e, i) => i) : E.meritOrder(res, ui.period);
      if (!ui.includeEmpty) order = order.filter((i) => E.isNum(p.avgs[i]));
      ids = order.map((i) => res.list[i].id);
    }
    return ids.map((id) => E.bulletinData(st, res, id, ui.period)).filter(Boolean);
  }

  /** Réglages de l'écran des bulletins (créés au besoin, réinitialisés au changement de classe). */
  EC.blUi = () => {
    const app = EC.app;
    if (!app.ui.bl) app.ui.bl = { mode: 'one', period: EC.defaultPeriod(), studentId: null, order: 'rank', includeEmpty: false, date: today(), stamp: true };
    return app.ui.bl;
  };

  EC.views.bulletins = {
    title: 'Bulletins de notes',

    actions() {
      return `<button class="btn" data-act="pdf">${EC.icon('download')} Enregistrer en PDF</button>
        <button class="btn primary" data-act="print">${EC.icon('print')} Imprimer…</button>`;
    },
    bindActions(box) {
      box.querySelector('[data-act="pdf"]').addEventListener('click', () => this.output(true));
      box.querySelector('[data-act="print"]').addEventListener('click', () => this.output(false));
    },
    exportPdf() {
      return this.output(true);
    },

    async output(pdf) {
      const ui = EC.app.ui.bl;
      let items = selection();
      if (!items.length) return EC.toast('Aucun bulletin à imprimer : saisissez des notes ou cochez « Inclure les élèves sans note ».', 'error');
      // Chaque bulletin doit porter le matricule de l'élève.
      const noMat = items.filter((d) => !String(d.student.matricule || '').trim());
      if (noMat.length) {
        const ok = await EC.confirm({
          title: 'Matricule manquant',
          html: `<p><b>${noMat.length} élève(s)</b> n'ont pas de matricule${noMat.length <= 5 ? ' : ' + EC.esc(noMat.map((d) => d.name).join(', ')) : ''}.</p><p>Chaque bulletin doit porter son matricule. Ecolerr peut en générer automatiquement (de la forme 26-0001, uniques dans toute l'école) ; vous pourrez les modifier dans « Élèves ».</p>`,
          confirmText: 'Générer et continuer',
        });
        if (!ok) return;
        const ids = new Set(noMat.map((d) => d.student.id));
        EC.mutate((x) => {
          for (const s of x.students) if (ids.has(s.id) && !String(s.matricule || '').trim()) s.matricule = EC.Schema.nextMatricule(x);
        });
        items = selection();
        EC.rerender();
      }
      if (items.length > 1 && !pdf) {
        const ok = await EC.confirm({
          title: `Imprimer ${items.length} bulletins ?`,
          message: `Un bulletin par page (${items.length} pages A4). Pour vérifier avant d'imprimer, vous pouvez d'abord les enregistrer en PDF.`,
          confirmText: 'Continuer',
        });
        if (!ok) return;
      }
      const label = EC.model().byKey[ui.period].label;
      const s = EC.cs().settings;
      const title = items.length === 1 ? `Bulletin ${items[0].name} ${label}` : `Bulletins ${s.classe} ${label}`;
      const html = items.map((d) => EC.bulletinHtml(d, { date: ui.date, stamp: ui.stamp })).join('');
      EC.toast(items.length > 1 ? 'Préparation de ' + items.length + ' bulletins…' : 'Préparation du bulletin…');
      const r = await EC.printBulletins(html, { title, pdf });
      if (!r || !r.ok) return EC.reportError(r, 'Impression impossible.');
      if (r.canceled) return;
      EC.toast(pdf ? `PDF enregistré (${items.length} page(s)) : ${r.file}` : 'Envoyé à l\'imprimante.', 'ok');
    },

    render(root) {
      if (EC.needClass(root)) return;
      const app = EC.app;
      const st = EC.cs();
      const model = EC.model();
      const res = EC.compute();
      const ui = EC.blUi();
      if (!res.periods[ui.period]) ui.period = EC.defaultPeriod();
      if (!res.list.length) {
        root.innerHTML = `<div class="card empty"><h2>Aucun élève inscrit</h2><p>Inscrivez les élèves et saisissez des notes pour produire des bulletins.</p><div class="row"><button class="btn primary" data-go>Inscrire des élèves</button></div></div>`;
        root.querySelector('[data-go]').addEventListener('click', () => EC.go('students'));
        return;
      }
      if (!ui.studentId || !res.position.has(ui.studentId)) ui.studentId = res.list[0].id;
      EC.injectBulletinImages();
      const b = EC.app.state.settings.bulletin;
      const hasStamp = !!(b.cachet || b.signature);
      const items = selection();
      const idx = res.position.get(ui.studentId);

      root.innerHTML = `
        <div class="card no-print" style="margin-bottom:14px">
          <div class="row" style="gap:18px;align-items:flex-end">
            <label class="field"><span>Période du bulletin</span>
              <select id="blPeriod">${model.periods.map((p) => `<option value="${p.key}" ${p.key === ui.period ? 'selected' : ''}>${EC.esc(p.label)}</option>`).join('')}</select></label>
            <div class="field"><span>Imprimer</span>
              <div class="tabs" role="tablist"><button class="tab" role="tab" data-mode="one" aria-selected="${ui.mode === 'one'}">Un seul élève</button><button class="tab" role="tab" data-mode="all" aria-selected="${ui.mode === 'all'}">Toute la classe</button></div></div>
            ${
              ui.mode === 'one'
                ? `<div class="field"><span>Élève</span><div class="row" style="gap:6px">
                    <button class="btn icon" data-step="-1" aria-label="Élève précédent" ${idx === 0 ? 'disabled' : ''}>${EC.icon('left')}</button>
                    <select id="blStudent" style="min-width:280px">${res.list.map((e) => `<option value="${e.id}" ${e.id === ui.studentId ? 'selected' : ''}>${EC.esc(e.student.matricule ? e.student.matricule + ' — ' : '')}${EC.esc(e.name)}</option>`).join('')}</select>
                    <button class="btn icon" data-step="1" aria-label="Élève suivant" ${idx === res.list.length - 1 ? 'disabled' : ''}>${EC.icon('right')}</button></div></div>`
                : `<label class="field"><span>Ordre</span><select id="blOrder"><option value="rank" ${ui.order !== 'list' ? 'selected' : ''}>Par rang (ordre de mérite)</option><option value="list" ${ui.order === 'list' ? 'selected' : ''}>Ordre d'inscription</option></select></label>
                   <label style="display:flex;gap:6px;align-items:center;padding-bottom:7px"><input type="checkbox" id="blEmpty" ${ui.includeEmpty ? 'checked' : ''}> Inclure les élèves sans note</label>`
            }
            <label class="field"><span>Date du bulletin</span><input type="date" id="blDate" value="${EC.esc(ui.date)}"></label>
            <label style="display:flex;gap:6px;align-items:center;padding-bottom:7px" title="${hasStamp ? '' : 'Ajoutez le cachet et la signature dans Paramètres'}"><input type="checkbox" id="blStamp" ${ui.stamp && hasStamp ? 'checked' : ''} ${hasStamp ? '' : 'disabled'}> Cachet et signature</label>
          </div>
          <p class="hint" style="margin:10px 0 0">
            ${items.length} bulletin(s) à produire — un par page A4.
            ${!hasStamp ? 'Cachet, signature, logo et en-tête officiel se règlent dans <a href="#" id="toSettings">Paramètres</a>.' : ''}
            ${ui.mode === 'all' && !ui.includeEmpty ? 'Les élèves sans moyenne pour cette période sont ignorés.' : ''}
            ${!model.byKey[ui.period].entry ? ' Pour un semestre ou l\'année, la colonne « Notes » affiche la note de chaque matière calculée avec la même formule que la moyenne générale.' : ''}
          </p>
        </div>
        <div class="bl-preview">
          ${items.slice(0, PREVIEW_MAX).map((d) => `<div class="bl-page">${EC.bulletinHtml(d, { date: ui.date, stamp: ui.stamp })}</div>`).join('') || '<div class="card empty"><h2>Aucun bulletin</h2><p>Aucun élève n\'a de moyenne pour cette période.</p></div>'}
          ${items.length > PREVIEW_MAX ? `<p class="hint" style="text-align:center">Aperçu des ${PREVIEW_MAX} premiers bulletins sur ${items.length}. L'impression et le PDF contiennent tous les bulletins.</p>` : ''}
        </div>`;

      const rerender = () => EC.rerender();
      root.querySelector('#blPeriod').addEventListener('change', (e) => ((ui.period = e.target.value), rerender()));
      root.querySelectorAll('[data-mode]').forEach((t) => t.addEventListener('click', () => ((ui.mode = t.dataset.mode), rerender())));
      const stu = root.querySelector('#blStudent');
      if (stu) stu.addEventListener('change', (e) => ((ui.studentId = e.target.value), rerender()));
      root.querySelectorAll('[data-step]').forEach((bt) => bt.addEventListener('click', () => ((ui.studentId = res.list[idx + Number(bt.dataset.step)].id), rerender())));
      const ord = root.querySelector('#blOrder');
      if (ord) ord.addEventListener('change', (e) => ((ui.order = e.target.value), rerender()));
      const emp = root.querySelector('#blEmpty');
      if (emp) emp.addEventListener('change', (e) => ((ui.includeEmpty = e.target.checked), rerender()));
      root.querySelector('#blDate').addEventListener('change', (e) => ((ui.date = e.target.value || today()), rerender()));
      root.querySelector('#blStamp').addEventListener('change', (e) => ((ui.stamp = e.target.checked), rerender()));
      const link = root.querySelector('#toSettings');
      if (link) link.addEventListener('click', (e) => (e.preventDefault(), EC.go('settings')));
    },
  };
})();
