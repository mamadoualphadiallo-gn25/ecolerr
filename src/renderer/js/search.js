/* Recherche d'un élève par matricule ou par nom, dans toute l'école (barre latérale, Ctrl+K). */
(function () {
  'use strict';
  const EC = window.EC;

  let results = [];
  let active = 0;

  const box = () => document.getElementById('gSearch');
  const list = () => document.getElementById('gResults');

  function close() {
    const l = list();
    if (l) {
      l.hidden = true;
      l.innerHTML = '';
    }
    results = [];
    active = 0;
    if (box()) box().setAttribute('aria-expanded', 'false');
  }

  /** Affiche la classe de l'élève puis l'écran demandé : « card » (fiche) ou « bulletins ». */
  EC.openStudent = (studentId, target) => {
    const s = EC.app.state.students.find((x) => x.id === studentId);
    if (!s) return;
    if (s.classId !== EC.classId()) EC.setClass(s.classId);
    EC.app.ui.studentId = s.id;
    if (target === 'bulletins') {
      const bl = EC.blUi();
      bl.mode = 'one';
      bl.studentId = s.id;
    }
    EC.go(target);
  };

  function place() {
    const r = box().getBoundingClientRect();
    const l = list();
    l.style.top = Math.round(r.bottom + 6) + 'px';
    l.style.left = Math.round(r.left) + 'px';
  }

  function render() {
    const l = list();
    place();
    if (!results.length) {
      l.innerHTML = `<div class="gs-empty">Aucun élève trouvé.</div>`;
      l.hidden = false;
      return;
    }
    l.innerHTML = results
      .map((r, i) => {
        const s = r.student;
        const mat = s.matricule ? EC.esc(s.matricule) : '<i>sans matricule</i>';
        const cyc = r.classe ? EC.esc(r.classe.name) + ' · ' + EC.esc(EC.programLabel(r.classe.programId)) : '—';
        return `<div class="gs-row ${i === active ? 'on' : ''}" role="option" data-i="${i}" aria-selected="${i === active}">
          <div class="gs-main"><b class="gs-mat">${mat}</b><span class="gs-name">${EC.esc(s.nom)} ${EC.esc(s.prenom)}</span><span class="gs-class">${cyc}</span></div>
          <div class="gs-act"><button type="button" class="btn small" data-open="card" data-i="${i}">Fiche</button><button type="button" class="btn small" data-open="bulletins" data-i="${i}">Bulletin</button></div>
        </div>`;
      })
      .join('');
    l.hidden = false;
    box().setAttribute('aria-expanded', 'true');
  }

  function run() {
    const q = box().value;
    if (!q.trim()) return close();
    results = EC.Search.searchStudents(EC.app.state, q, 12);
    // Un matricule saisi en entier arrive en premier ; sinon on garde le meilleur score.
    active = 0;
    render();
  }

  function open(i, target) {
    const r = results[i];
    if (!r) return;
    const id = r.student.id;
    box().value = '';
    close();
    box().blur();
    EC.openStudent(id, target);
  }

  EC.initSearch = () => {
    const input = box();
    if (!input) return;
    input.addEventListener('input', run);
    input.addEventListener('focus', () => input.value.trim() && run());
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        input.value = '';
        close();
        input.blur();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!results.length) return;
        e.preventDefault();
        active = (active + (e.key === 'ArrowDown' ? 1 : results.length - 1)) % results.length;
        render();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (!results.length) return run();
        open(active, e.ctrlKey || e.shiftKey ? 'bulletins' : 'card');
      }
    });
    list().addEventListener('mousedown', (e) => e.preventDefault()); // garde le focus : le clic ne ferme pas la liste avant d'agir
    list().addEventListener('click', (e) => {
      const b = e.target.closest('[data-open]');
      if (b) return open(Number(b.dataset.i), b.dataset.open);
      const row = e.target.closest('.gs-row');
      if (row) open(Number(row.dataset.i), 'card');
    });
    input.addEventListener('blur', () => setTimeout(close, 120));
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'k' || e.key === 'K' || e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        input.focus();
        input.select();
      }
    });
  };
})();
