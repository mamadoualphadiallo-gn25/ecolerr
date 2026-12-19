(function () {
  'use strict';
  const EC = window.EC;
  const E = EC.Engine;

  let rows = new Map(); // studentId -> { tr, avg, rank, mention, dec }
  let footCells = new Map(); // subjectId -> td
  let summaryEl = null;

  function cur() {
    const ui = EC.app.ui;
    const m = EC.model();
    if (!ui.month || !m || !m.byKey[ui.month] || !m.byKey[ui.month].entry) ui.month = EC.defaultMonth();
    return ui.month;
  }

  const labelOf = (key) => EC.model().byKey[key].label;

  /** Les saisies tolèrent une virgule ou un point en fin de frappe (« 12, » avant « 12,5 »). */
  function parseLive(text) {
    return E.parseGrade(String(text).replace(/[.,]\s*$/, ''));
  }

  function cellHtml(s, sub, month) {
    const g = EC.app.state.grades[s.id] && EC.app.state.grades[s.id][month];
    const v = g ? g[sub.id] : undefined;
    return `<td class="${sub.coef > 0 ? '' : 'unused-col'}"><input class="cell in" inputmode="decimal" autocomplete="off" data-sid="${s.id}" data-sub="${sub.id}" value="${E.isNum(v) ? EC.fmtGrade(v) : ''}" ${sub.coef > 0 ? '' : 'title="Matière non comptée (coefficient 0)"'} aria-label="${EC.esc(sub.name)} — ${EC.esc(s.nom + ' ' + s.prenom)}"></td>`;
  }

  /** Met à jour moyennes, rangs, mentions, décisions et pied de tableau pour le mois affiché. */
  function refresh(month) {
    const st = EC.cs();
    const res = EC.compute();
    const p = res.periods[month];
    res.list.forEach((e, i) => {
      const r = rows.get(e.id);
      if (!r) return;
      const avg = p.avgs[i];
      const has = E.isNum(avg);
      // Moyenne vide tant que toutes les matières ne sont pas notées : on montre l'avancement (ex. 3/7).
      const prog = has ? null : E.entryProgress(EC.app.state.grades[e.id] && EC.app.state.grades[e.id][month], st.settings.subjects);
      r.avg.textContent = has ? EC.fmt(avg) : prog.have > 0 ? `${prog.have}/${prog.need}` : '';
      r.avg.title = has || !prog.have ? '' : `Notes saisies : ${prog.have} sur ${prog.need}. La moyenne apparaît quand toutes les matières sont notées.`;
      r.avg.className = 'avg ' + (has ? E.gradeBand(avg, st.settings) : prog && prog.have > 0 ? 'incomplete' : '');
      r.rank.textContent = has ? p.ranks[i] : '';
      r.mention.textContent = has ? p.mentions[i] : '';
      r.mention.className = 't ' + (has ? E.gradeBand(avg, st.settings) : '');
      r.dec.textContent = has ? p.decisions[i] : '';
      r.dec.className = 't ' + (has ? (avg >= st.settings.threshold ? 'dec-ok' : 'dec-ko') : '');
    });
    const sa = E.subjectAverages(st, month);
    for (const [id, td] of footCells) td.textContent = EC.fmt(sa[id]);
    const stats = E.classStats(st, res, month);
    if (summaryEl) {
      summaryEl.innerHTML = `Classés : <b>${stats.classes}</b> / ${stats.effectif} · Moyenne de la classe : <b>${stats.mean === null ? '—' : EC.fmt(stats.mean)}</b> · Réussite : <b>${EC.pct(stats.successRate)}</b>`;
    }
  }

  EC.views.grades = {
    title: 'Saisie des notes',
    destroy() {
      rows = new Map();
      footCells = new Map();
      summaryEl = null;
    },

    actions() {
      return `<button class="btn" data-act="pdf">${EC.icon('print')} Enregistrer en PDF</button>`;
    },
    bindActions(box) {
      box.querySelector('[data-act="pdf"]').addEventListener('click', () => {
        if (!EC.cs()) return;
        EC.printPdf(`Notes ${EC.cs().settings.classe} ${labelOf(cur())}`, true);
      });
    },
    landscape: true,

    render(root) {
      if (EC.needClass(root)) return;
      const st = EC.cs();
      const model = EC.model();
      const subjects = st.settings.subjects;
      const students = EC.activeStudents();

      if (!subjects.length || !students.length) {
        root.innerHTML = `<div class="card empty"><h2>${!subjects.length ? 'Aucune matière définie' : 'Aucun élève inscrit'}</h2>
          <p>${!subjects.length ? `Définissez les matières et leurs coefficients du cycle « ${EC.esc(st.programMeta.label)} » avant de saisir des notes.` : 'Inscrivez d\'abord les élèves de la classe.'}</p>
          <div class="row">${!subjects.length ? '<button class="btn primary" data-go="settings">Ouvrir les paramètres</button>' : ''}${!students.length ? '<button class="btn primary" data-go="students">Inscrire des élèves</button>' : ''}</div></div>`;
        root.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => EC.go(b.dataset.go)));
        return;
      }

      const names = new Map(EC.compute().list.map((e) => [e.id, e.name]));
      const month = cur();
      const monthLabel = labelOf(month);
      rows = new Map();
      footCells = new Map();

      root.innerHTML = `
        <div class="print-title"><h2>Notes — ${EC.esc(monthLabel)}</h2><p>${EC.esc(EC.contextLine())}</p></div>
        <div class="toolbar no-print">
          <div class="tabs" role="tablist">${model.entries.map((m) => {
            const f = EC.monthFill(m.key);
            return `<button class="tab" role="tab" data-month="${m.key}" aria-selected="${m.key === month}"><span class="dot ${f >= 1 ? 'full' : f > 0 ? 'some' : ''}"></span>${EC.esc(model.model === 'compo3' ? m.label : m.short + (m.key === 'jan' ? ' · Compo 1' : m.key === 'jun' ? ' · Compo 2' : ''))}</button>`;
          }).join('')}</div>
          <input type="search" id="q" placeholder="Rechercher un élève…" style="min-width:220px">
        </div>
        <div class="row no-print" style="margin-bottom:8px"><span id="summary"></span><span class="spacer"></span>
          <span class="hint">Chaque élève doit avoir une note dans toutes les matières pour obtenir sa moyenne (saisir 0 pour un zéro) · Entrée ou ↓ : élève suivant · Ctrl+V : coller un bloc depuis Excel</span></div>
        <div class="table-wrap fill">
          <table id="grid">
            <thead><tr>
              <th class="sticky-1">N°</th><th class="sticky-2" style="text-align:left">Nom et prénom</th>
              ${subjects.map((s) => `<th class="${s.coef > 0 ? '' : 'unused'}" style="min-width:92px">${EC.esc(s.name)}<small>${s.coef > 0 ? 'coef ' + EC.fmtGrade(s.coef) : 'non comptée'}</small></th>`).join('')}
              <th style="min-width:86px">Moyenne /20</th><th style="min-width:54px">Rang</th><th style="min-width:110px">Mention</th><th style="min-width:180px">Décision</th>
            </tr></thead>
            <tbody>${students
              .map(
                (s) => `<tr data-sid="${s.id}"><td class="sticky-1">${st.students.indexOf(s) + 1}</td><td class="sticky-2 t">${EC.esc(names.get(s.id))}</td>${subjects.map((sub) => cellHtml(s, sub, month)).join('')}<td class="avg calc"></td><td class="rk calc"></td><td class="t calc"></td><td class="t calc"></td></tr>`
              )
              .join('')}</tbody>
            <tfoot><tr><td class="sticky-1"></td><td class="sticky-2 t">Moyenne de la classe</td>${subjects.map((s) => `<td class="avg" data-foot="${s.id}"></td>`).join('')}<td colspan="4"></td></tr></tfoot>
          </table>
        </div>`;

      summaryEl = root.querySelector('#summary');
      root.querySelectorAll('tbody tr').forEach((tr) => {
        const tds = tr.querySelectorAll('td');
        const n = tds.length;
        rows.set(tr.dataset.sid, { tr, avg: tds[n - 4], rank: tds[n - 3], mention: tds[n - 2], dec: tds[n - 1] });
      });
      root.querySelectorAll('[data-foot]').forEach((td) => footCells.set(td.dataset.foot, td));
      refresh(month);

      root.querySelector('.tabs').addEventListener('click', (e) => {
        const b = e.target.closest('[data-month]');
        if (!b) return;
        EC.app.ui.month = b.dataset.month;
        EC.rerender();
      });

      const q = root.querySelector('#q');
      q.addEventListener('input', () => {
        const f = EC.normName(q.value.trim());
        const list = EC.compute().list;
        for (const e of list) rows.get(e.id).tr.hidden = !!f && !EC.normName(e.name + ' ' + e.student.matricule).includes(f);
      });

      const tbody = root.querySelector('tbody');

      tbody.addEventListener('focusin', (e) => {
        if (e.target.matches('input.cell')) e.target.select();
      });

      tbody.addEventListener('input', (e) => {
        const el = e.target;
        if (!el.matches('input.cell')) return;
        const r = parseLive(el.value);
        if (r.error) {
          el.classList.add('invalid');
          el.title = r.error;
          return;
        }
        el.classList.remove('invalid');
        el.title = '';
        EC.setGrade(el.dataset.sid, month, el.dataset.sub, r.empty ? null : r.value);
        refresh(month);
      });

      // À la sortie d'une case : une saisie invalide est annulée (la dernière valeur valide est restaurée).
      tbody.addEventListener('change', (e) => {
        const el = e.target;
        if (!el.matches('input.cell')) return;
        const r = parseLive(el.value);
        const g = EC.app.state.grades[el.dataset.sid];
        const stored = g && g[month] ? g[month][el.dataset.sub] : undefined;
        if (r.error) {
          EC.toast(r.error + ' La valeur précédente a été conservée.', 'error');
          el.classList.remove('invalid');
          el.title = '';
        }
        el.value = E.isNum(stored) ? EC.fmtGrade(stored) : '';
      });

      tbody.addEventListener('keydown', (e) => {
        const el = e.target;
        if (!el.matches('input.cell')) return;
        const tr = el.closest('tr');
        const col = Array.from(tr.querySelectorAll('input.cell')).indexOf(el);
        const move = (target) => {
          if (!target) return;
          e.preventDefault();
          target.focus();
        };
        const sibling = (dir) => {
          let n = dir > 0 ? tr.nextElementSibling : tr.previousElementSibling;
          while (n && n.hidden) n = dir > 0 ? n.nextElementSibling : n.previousElementSibling;
          return n ? n.querySelectorAll('input.cell')[col] : null;
        };
        if (e.key === 'Enter' || e.key === 'ArrowDown') move(sibling(e.shiftKey && e.key === 'Enter' ? -1 : 1));
        else if (e.key === 'ArrowUp') move(sibling(-1));
        else if (e.key === 'ArrowRight' && (el.selectionStart === el.value.length || el.selectionStart === 0 && el.selectionEnd === el.value.length)) move(tr.querySelectorAll('input.cell')[col + 1]);
        else if (e.key === 'ArrowLeft' && (el.selectionEnd === 0 || el.selectionStart === 0 && el.selectionEnd === el.value.length)) move(tr.querySelectorAll('input.cell')[col - 1]);
        else if (e.key === 'Escape') {
          const g = EC.app.state.grades[el.dataset.sid];
          const stored = g && g[month] ? g[month][el.dataset.sub] : undefined;
          el.value = E.isNum(stored) ? EC.fmtGrade(stored) : '';
          el.classList.remove('invalid');
        }
      });

      // Collage d'un bloc de notes depuis Excel (lignes = élèves, colonnes = matières).
      tbody.addEventListener('paste', (e) => {
        const el = e.target;
        if (!el.matches('input.cell')) return;
        const text = e.clipboardData && e.clipboardData.getData('text');
        if (!text || (!text.includes('\t') && !text.includes('\n'))) return;
        e.preventDefault();
        const block = EC.parseClipboard(text);
        const trs = Array.from(tbody.querySelectorAll('tr')).filter((t) => !t.hidden);
        let r0 = trs.indexOf(el.closest('tr'));
        const c0 = Array.from(el.closest('tr').querySelectorAll('input.cell')).indexOf(el);
        let bad = 0;
        let done = 0;
        block.forEach((cols, i) => {
          const tr = trs[r0 + i];
          if (!tr) return;
          const inputs = tr.querySelectorAll('input.cell');
          cols.forEach((c, j) => {
            const inp = inputs[c0 + j];
            if (!inp) return;
            const r = E.parseGrade(c);
            if (r.error) {
              bad++;
              return;
            }
            EC.setGrade(inp.dataset.sid, month, inp.dataset.sub, r.empty ? null : r.value);
            inp.value = r.empty ? '' : EC.fmtGrade(r.value);
            done++;
          });
        });
        refresh(month);
        EC.toast(`${done} case(s) collée(s)` + (bad ? ` — ${bad} valeur(s) invalide(s) ignorée(s) (notes de 0 à 20).` : '.'), bad ? 'error' : 'ok');
      });
    },
  };
})();
