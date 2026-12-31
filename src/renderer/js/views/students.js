(function () {
  'use strict';
  const EC = window.EC;
  const E = EC.Engine;

  const FIELDS = ['matricule', 'nom', 'prenom', 'sexe', 'naissance', 'lieu', 'parent', 'tel', 'obs'];

  function rowHtml(s, i, dup) {
    const inp = (f, extra) => `<input class="in ${f === 'matricule' ? 'mat' : ''}" data-f="${f}" value="${EC.esc(s[f])}" ${extra || ''} autocomplete="off">`;
    return `<tr data-sid="${s.id}" class="${dup ? 'dup' : ''}">
      <td class="sticky-1 num-cell">${i + 1}</td>
      <td class="t">${inp('matricule', 'maxlength="40"')}</td>
      <td class="t">${inp('nom', 'maxlength="80"')}</td>
      <td class="t">${inp('prenom', 'maxlength="80"')}</td>
      <td class="c"><select data-f="sexe" aria-label="Sexe"><option value=""></option><option value="M" ${s.sexe === 'M' ? 'selected' : ''}>M</option><option value="F" ${s.sexe === 'F' ? 'selected' : ''}>F</option></select></td>
      <td class="t"><input class="in" type="date" data-f="naissance" value="${/^\d{4}-\d{2}-\d{2}$/.test(s.naissance) ? s.naissance : ''}">${/^\d{4}-\d{2}-\d{2}$/.test(s.naissance) || !s.naissance ? '' : `<span class="hint" title="Date au format libre">${EC.esc(s.naissance)}</span>`}</td>
      <td class="t">${inp('lieu', 'maxlength="80"')}</td>
      <td class="t">${inp('parent', 'maxlength="120"')}</td>
      <td class="t">${inp('tel', 'maxlength="40"')}</td>
      <td class="t">${inp('obs', 'maxlength="300"')}</td>
      <td class="c"><button class="btn small icon danger" data-del title="Supprimer cet élève" aria-label="Supprimer cet élève">${EC.icon('trash', 15)}</button></td>
    </tr>`;
  }

  function duplicateMatricules() {
    const count = new Map();
    EC.app.state.students.forEach((s) => {
      const m = s.matricule.trim();
      if (m) count.set(m, (count.get(m) || 0) + 1);
    });
    return new Set([...count].filter(([, n]) => n > 1).map(([m]) => m));
  }

  EC.views.students = {
    title: 'Élèves',

    actions() {
      return `<button class="btn" data-act="sort">${EC.icon('sort')} Trier A → Z</button>
        <button class="btn primary" data-act="add">${EC.icon('plus')} Ajouter un élève</button>`;
    },
    bindActions(box) {
      box.querySelector('[data-act="add"]').addEventListener('click', () => this.add());
      box.querySelector('[data-act="sort"]').addEventListener('click', () => this.sort());
    },

    add() {
      const st = EC.app.state;
      if (!EC.cs()) return EC.toast('Créez d\'abord une classe (Paramètres).', 'error');
      if (EC.cs().students.length >= E.MAX_STUDENTS) return EC.toast(`Maximum ${E.MAX_STUDENTS} élèves par classe atteint.`, 'error');
      if (st.students.length >= E.MAX_STUDENTS_TOTAL) return EC.toast(`Maximum ${E.MAX_STUDENTS_TOTAL} élèves dans l'école atteint.`, 'error');
      const s = { id: EC.Schema.uid('e'), classId: EC.classId(), matricule: EC.Schema.nextMatricule(st), nom: '', prenom: '', sexe: '', naissance: '', lieu: '', parent: '', tel: '', obs: '' };
      EC.mutate((x) => x.students.push(s));
      EC.app.ui.filter = '';
      this.render(document.getElementById('view'));
      const row = document.querySelector(`tr[data-sid="${s.id}"]`);
      if (row) {
        row.scrollIntoView({ block: 'center' });
        row.querySelector('[data-f="nom"]').focus();
      }
    },

    async sort() {
      if (!EC.cs() || !EC.cs().students.length) return;
      const ok = await EC.confirm({
        title: 'Trier les élèves de cette classe par ordre alphabétique ?',
        message: 'Les numéros (N°) seront renumérotés. Les notes restent associées à chaque élève.',
        confirmText: 'Trier',
      });
      if (!ok) return;
      const classId = EC.classId();
      EC.mutate((x) => {
        // Seuls les élèves de cette classe sont triés ; ils gardent leurs places dans la liste de l'école.
        const slots = [];
        x.students.forEach((e, i) => e.classId === classId && slots.push(i));
        const sorted = slots.map((i) => x.students[i]).sort((a, b) => EC.normName(a.nom + ' ' + a.prenom).localeCompare(EC.normName(b.nom + ' ' + b.prenom), 'fr'));
        slots.forEach((i, k) => (x.students[i] = sorted[k]));
      });
      this.render(document.getElementById('view'));
      EC.toast('Élèves triés par nom.', 'ok');
    },

    render(root) {
      if (EC.needClass(root)) return;
      const list = EC.cs().students;
      const dups = duplicateMatricules();
      root.innerHTML = `
        <div class="toolbar no-print">
          <input type="search" id="q" placeholder="Rechercher un nom, un matricule…" value="${EC.esc(EC.app.ui.filter)}" style="min-width:300px">
          <span class="badge" id="count"></span>
          <button class="btn small" id="genMat" hidden title="Donne un matricule unique (ex. 26-0001) aux élèves de cette classe qui n'en ont pas">Générer les matricules manquants</button>
          <span class="hint">Astuce : copiez des lignes dans Excel (Matricule, Nom, Prénom, Sexe…) puis collez-les dans une case avec Ctrl+V.</span>
        </div>
        <div class="table-wrap fill">
          <table id="tbl">
            <thead><tr>
              <th class="sticky-1">N°</th><th style="min-width:110px">Matricule</th><th style="min-width:170px">Nom</th><th style="min-width:170px">Prénom</th><th style="width:70px">Sexe</th>
              <th style="min-width:150px">Naissance</th><th style="min-width:150px">Lieu de naissance</th><th style="min-width:170px">Parent / Tuteur</th><th style="min-width:130px">Téléphone</th><th style="min-width:200px">Observations</th><th style="width:50px"></th>
            </tr></thead>
            <tbody>${
              list.length
                ? list.map((s, i) => rowHtml(s, i, s.matricule.trim() && dups.has(s.matricule.trim()))).join('')
                : `<tr><td colspan="11" class="empty-row">Aucun élève inscrit. Cliquez sur « Ajouter un élève » ou collez une liste depuis Excel.</td></tr>`
            }</tbody>
          </table>
        </div>`;
      const body = root.querySelector('tbody');
      const q = root.querySelector('#q');

      const applyFilter = () => {
        const f = EC.normName(q.value.trim());
        EC.app.ui.filter = q.value;
        let shown = 0;
        body.querySelectorAll('tr[data-sid]').forEach((tr) => {
          const s = list.find((x) => x.id === tr.dataset.sid);
          const hay = EC.normName(`${s.matricule} ${s.nom} ${s.prenom}`);
          const vis = !f || hay.includes(f);
          tr.hidden = !vis;
          if (vis) shown++;
        });
        root.querySelector('#count').textContent = `${shown} affiché(s) · ${list.length} / ${E.MAX_STUDENTS}`;
      };
      q.addEventListener('input', applyFilter);
      applyFilter();

      const gen = root.querySelector('#genMat');
      const missing = list.filter((s) => !s.matricule.trim()).length;
      gen.hidden = !missing;
      gen.textContent = `Générer les matricules manquants (${missing})`;
      gen.addEventListener('click', () => {
        const classId = EC.classId();
        let n = 0;
        EC.mutate((x) => (n = EC.Schema.assignMissingMatricules(x, classId)));
        this.render(document.getElementById('view'));
        EC.toast(`${n} matricule(s) généré(s). Vous pouvez les modifier dans la colonne « Matricule ».`, 'ok');
      });

      body.addEventListener('change', (e) => {
        const el = e.target.closest('[data-f]');
        if (!el) return;
        const tr = el.closest('tr');
        const f = el.dataset.f;
        let v = el.value.trim();
        if (f === 'sexe') v = v.toUpperCase();
        EC.mutate((x) => {
          const s = x.students.find((y) => y.id === tr.dataset.sid);
          if (s) s[f] = v;
        });
        if (f === 'matricule') {
          const d = duplicateMatricules();
          body.querySelectorAll('tr[data-sid]').forEach((r) => {
            const s = EC.app.state.students.find((y) => y.id === r.dataset.sid);
            r.classList.toggle('dup', !!(s.matricule.trim() && d.has(s.matricule.trim())));
          });
          if (v && d.has(v)) EC.toast(`Le matricule « ${v} » est utilisé par plusieurs élèves.`, 'error');
        }
      });

      body.addEventListener('click', async (e) => {
        const del = e.target.closest('[data-del]');
        if (!del) return;
        const tr = del.closest('tr');
        const s = EC.app.state.students.find((y) => y.id === tr.dataset.sid);
        const hasGrades = !!EC.app.state.grades[s.id];
        const name = `${s.nom} ${s.prenom}`.trim() || 'cet élève';
        const ok = await EC.confirm({
          title: 'Supprimer cet élève ?',
          message: `${name} sera retiré de la liste${hasGrades ? ' et toutes ses notes seront supprimées' : ''}. Cette action est définitive (une sauvegarde automatique existe cependant, voir « Données et sauvegardes »).`,
          confirmText: 'Supprimer',
          danger: true,
        });
        if (!ok) return;
        EC.mutate((x) => {
          x.students = x.students.filter((y) => y.id !== s.id);
          delete x.grades[s.id];
        });
        this.render(document.getElementById('view'));
        EC.toast('Élève supprimé.', 'ok');
      });

      // Collage de lignes depuis Excel : remplit à partir de la case active, ajoute des lignes si besoin.
      body.addEventListener('paste', (e) => {
        const el = e.target.closest('[data-f]');
        const text = e.clipboardData && e.clipboardData.getData('text');
        if (!el || !text || (!text.includes('\t') && !text.includes('\n'))) return;
        e.preventDefault();
        const rows = EC.parseClipboard(text);
        const startId = el.closest('tr').dataset.sid;
        const f0 = FIELDS.indexOf(el.dataset.f);
        let added = 0;
        let skipped = 0;
        const classId = EC.classId();
        EC.mutate((x) => {
          // On travaille sur les élèves de la classe, dans leur ordre ; les nouveaux sont ajoutés à la suite.
          const mine = x.students.filter((s) => s.classId === classId);
          let idx = mine.findIndex((s) => s.id === startId);
          rows.forEach((cols) => {
            if (idx >= mine.length) {
              if (mine.length >= E.MAX_STUDENTS || x.students.length >= E.MAX_STUDENTS_TOTAL) {
                skipped++;
                idx++;
                return;
              }
              const fresh = { id: EC.Schema.uid('e'), classId, matricule: '', _new: true, nom: '', prenom: '', sexe: '', naissance: '', lieu: '', parent: '', tel: '', obs: '' };
              x.students.push(fresh);
              mine.push(fresh);
              added++;
            }
            const s = mine[idx];
            cols.forEach((c, j) => {
              const f = FIELDS[f0 + j];
              if (!f) return;
              let v = c.trim();
              if (f === 'sexe') {
                const t = EC.normName(v)[0];
                v = t === 'f' ? 'F' : t === 'm' || t === 'g' ? 'M' : '';
              }
              s[f] = v;
            });
            if (s._new) {
              delete s._new;
              if (!s.matricule) s.matricule = EC.Schema.nextMatricule(x); // nouvel élève sans matricule collé
            }
            idx++;
          });
        });
        this.render(document.getElementById('view'));
        EC.toast(`${rows.length - skipped} ligne(s) collée(s)${added ? `, dont ${added} nouvel(le)(s) élève(s)` : ''}.` + (skipped ? ` ${skipped} ignorée(s) : maximum ${E.MAX_STUDENTS} élèves par classe.` : ''), skipped ? 'error' : 'ok');
      });
    },
  };
})();
