(function () {
  'use strict';
  const EC = window.EC;
  const E = EC.Engine;

  function dateFr(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : v || '—';
  }

  function sparkline(points, threshold) {
    const w = 640;
    const h = 120;
    const padL = 28;
    const padB = 20;
    const n = points.length;
    const x = (i) => padL + (i * (w - padL - 10)) / Math.max(1, n - 1);
    const y = (v) => 8 + (1 - v / 20) * (h - padB - 8);
    const grid = [0, 5, 10, 15, 20].map((v) => `<line x1="${padL}" x2="${w - 6}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" opacity=".12"/><text x="${padL - 5}" y="${y(v) + 3}" text-anchor="end" font-size="9" fill="currentColor" opacity=".6">${v}</text>`).join('');
    const thr = `<line x1="${padL}" x2="${w - 6}" y1="${y(threshold)}" y2="${y(threshold)}" stroke="#b3261e" stroke-dasharray="4 3" opacity=".7"/>`;
    const pts = points.map((p, i) => (E.isNum(p.v) ? { i, v: p.v } : null)).filter(Boolean);
    const line = pts.length > 1 ? `<polyline fill="none" stroke="var(--brand-2)" stroke-width="2.2" points="${pts.map((p) => `${x(p.i)},${y(p.v)}`).join(' ')}"/>` : '';
    const dots = pts.map((p) => `<circle cx="${x(p.i)}" cy="${y(p.v)}" r="3.6" fill="var(--accent)"><title>${EC.esc(points[p.i].label)} : ${EC.fmt(p.v)}</title></circle>`).join('');
    const labels = points.map((p, i) => `<text x="${x(i)}" y="${h - 5}" text-anchor="middle" font-size="9" fill="currentColor" opacity=".7">${EC.esc(p.label.slice(0, 3))}</text>`).join('');
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" role="img" aria-label="Évolution des moyennes">${grid}${thr}${line}${dots}${labels}</svg>`;
  }

  EC.views.card = {
    title: 'Fiche élève',

    actions() {
      return `<button class="btn" data-act="pdf">${EC.icon('print')} Enregistrer en PDF</button>`;
    },
    bindActions(box) {
      box.querySelector('[data-act="pdf"]').addEventListener('click', () => {
        const s = EC.app.state.students.find((x) => x.id === EC.app.ui.studentId);
        if (!EC.cs()) return;
        EC.printPdf('Fiche ' + (s ? `${s.nom} ${s.prenom}` : 'élève'), false);
      });
    },

    render(root) {
      if (EC.needClass(root)) return;
      const st = EC.cs();
      const model = EC.model();
      const ui = EC.app.ui;
      const res = EC.compute();
      if (!res.list.length) {
        root.innerHTML = `<div class="card empty"><h2>Aucun élève inscrit</h2><p>Inscrivez d'abord les élèves de la classe.</p><div class="row"><button class="btn primary" data-go>Inscrire des élèves</button></div></div>`;
        root.querySelector('[data-go]').addEventListener('click', () => EC.go('students'));
        return;
      }
      if (!ui.studentId || !res.position.has(ui.studentId)) ui.studentId = res.list[0].id;
      const idx = res.position.get(ui.studentId);
      const entry = res.list[idx];
      const s = entry.student;
      const sub = st.settings.subjects;

      const periodRow = (p) => {
        const r = E.resultFor(res, s.id, p.key);
        const has = E.isNum(r.avg);
        const band = has ? E.gradeBand(r.avg, st.settings) : '';
        const strong = !p.entry || p.kind === 'compo';
        return `<tr style="${strong ? 'font-weight:650' : ''}"><td class="t" style="${strong ? 'background:var(--surface-2)' : ''}">${EC.esc(p.label)}</td><td class="avg ${band}">${has ? EC.fmt(r.avg) : ''}</td>
          <td class="c">${has ? `${r.rank} / ${r.of}` : ''}</td><td class="t ${band}">${has ? EC.esc(r.mention) : ''}</td>
          <td class="t ${has ? (r.avg >= st.settings.threshold ? 'dec-ok' : 'dec-ko') : ''}">${has ? EC.esc(r.decision) : ''}</td></tr>`;
      };

      const monthsWithGrades = model.entries.filter((m) => sub.some((x) => E.isNum(((st.grades[s.id] || {})[m.key] || {})[x.id])));
      const points = model.entries.map((m) => ({ label: m.short, v: E.resultFor(res, s.id, m.key).avg }));

      root.innerHTML = `
        <div class="toolbar no-print">
          <button class="btn icon" data-step="-1" aria-label="Élève précédent" ${idx === 0 ? 'disabled' : ''}>${EC.icon('left')}</button>
          <select id="stu" style="min-width:320px" aria-label="Choisir un élève">${res.list.map((e) => `<option value="${e.id}" ${e.id === s.id ? 'selected' : ''}>${EC.esc(e.student.matricule ? e.student.matricule + ' — ' : '')}${EC.esc(e.name)}</option>`).join('')}</select>
          <button class="btn icon" data-step="1" aria-label="Élève suivant" ${idx === res.list.length - 1 ? 'disabled' : ''}>${EC.icon('right')}</button>
          <span class="hint">${idx + 1} / ${res.list.length}</span>
        </div>
        <article class="sheet">
          <div class="sheet-head"><div><h2>Fiche de résultats</h2><div class="hint">${EC.esc(EC.contextLine())}</div></div><div style="text-align:right"><b style="font-size:17px">${EC.esc(entry.name)}</b><div class="hint">${s.matricule ? 'Matricule ' + EC.esc(s.matricule) : ''}</div></div></div>
          <div class="id-grid">
            <div><span>Sexe</span><b>${s.sexe === 'F' ? 'Féminin' : s.sexe === 'M' ? 'Masculin' : '—'}</b></div>
            <div><span>Date de naissance</span><b>${EC.esc(dateFr(s.naissance))}</b></div>
            <div><span>Lieu de naissance</span><b>${EC.esc(s.lieu || '—')}</b></div>
            <div><span>Parent / Tuteur</span><b>${EC.esc(s.parent || '—')}</b></div>
            <div><span>Téléphone</span><b>${EC.esc(s.tel || '—')}</b></div>
            <div><span>Classe</span><b>${EC.esc(st.settings.classe)}${st.settings.teacher ? ' · ' + EC.esc(st.settings.teacher) : ''}</b></div>
          </div>
          <h3>Résultats par période</h3>
          <div class="table-wrap" style="box-shadow:none"><table><thead><tr><th style="text-align:left">Période</th><th>Moyenne /20</th><th>Rang</th><th>Mention</th><th>Décision</th></tr></thead>
            <tbody>${model.periods.map(periodRow).join('')}</tbody></table></div>
          <h3>Évolution des moyennes ${model.model === 'compo3' ? 'des compositions' : 'mensuelles'}</h3>
          ${sparkline(points, st.settings.threshold)}
          ${
            monthsWithGrades.length && sub.length
              ? `<h3>Notes par matière</h3><div class="table-wrap" style="box-shadow:none"><table><thead><tr><th style="text-align:left">Matière</th><th>Coef</th>${monthsWithGrades.map((m) => `<th>${EC.esc(m.short.length > 6 ? m.short.slice(0, 4) + '.' : m.short)}</th>`).join('')}</tr></thead>
              <tbody>${sub.map((x) => `<tr><td class="t">${EC.esc(x.name)}</td><td class="c">${EC.fmtGrade(x.coef)}</td>${monthsWithGrades.map((m) => { const v = ((st.grades[s.id] || {})[m.key] || {})[x.id]; return `<td class="c ${E.isNum(v) && v < st.settings.threshold ? 'dec-ko' : ''}">${E.isNum(v) ? EC.fmtGrade(v) : ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`
              : ''
          }
          ${s.obs ? `<h3>Observations</h3><p>${EC.esc(s.obs)}</p>` : ''}
        </article>`;

      const go = (id) => {
        ui.studentId = id;
        EC.rerender();
      };
      root.querySelector('#stu').addEventListener('change', (e) => go(e.target.value));
      root.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => go(res.list[idx + Number(b.dataset.step)].id)));
    },
  };
})();
