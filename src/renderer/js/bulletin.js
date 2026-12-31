/* Rendu HTML d'un bulletin de notes (modèle officiel guinéen, format A4 portrait). */
(function () {
  'use strict';
  const EC = window.EC;

  const TITLES = { month: 'BULLETIN DE NOTES MENSUEL', compo: 'BULLETIN DE NOTES DU TRIMESTRE', semester: 'BULLETIN DE NOTES DU SEMESTRE', final: 'BULLETIN DE NOTES ANNUEL' };
  const AVATAR =
    '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="#e4e4e4"/><circle cx="32" cy="25" r="11" fill="#fff"/><path d="M10 54c3-12 13-17 22-17s19 5 22 17a32 32 0 0 1-44 0z" fill="#fff"/></svg>';

  function dateFr(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
    return m ? `${m[3]}/${m[2]}/${m[1]}` : v || '';
  }

  /**
   * Les images (logo, cachet, signature) sont déclarées une seule fois dans une feuille de style :
   * 200 bulletins ne répètent donc pas 200 fois les mêmes données d'image.
   */
  EC.injectBulletinImages = () => {
    const b = EC.app.state.settings.bulletin;
    let el = document.getElementById('bl-images');
    if (!el) {
      el = document.createElement('style');
      el.id = 'bl-images';
      document.head.appendChild(el);
    }
    const rule = (cls, url) => (url ? `.${cls}{background-image:url("${url}")}` : '');
    el.textContent = rule('bl-logo-img', b.logo) + rule('bl-cachet-img', b.cachet) + rule('bl-signature-img', b.signature);
  };

  /** @param d données de Engine.bulletinData ; @param opts { date, stamp } */
  EC.bulletinHtml = (d, opts) => {
    const s = EC.cs().settings; // réglages de l'école + de la classe affichée
    const b = s.bulletin;
    const esc = EC.esc;
    const stu = d.student;
    const naissance = [dateFr(stu.naissance), stu.lieu ? 'à ' + stu.lieu : ''].filter(Boolean).join(' ');
    const rank = d.hasData ? `${d.rank} / ${d.of}` : '';
    const rows = d.rows
      .map(
        (r) => `<tr><td class="c">${r.n}</td><td class="subj">${esc(r.name)}</td><td class="c">${EC.fmtGrade(r.coef)}</td><td class="c note ${r.note !== null && r.note < s.threshold ? 'low' : ''}">${r.note === null ? '' : EC.fmt(r.note, r.note % 1 ? 2 : 0)}</td><td class="appr">${esc(r.appreciation)}</td></tr>`
      )
      .join('');
    const withStamp = opts.stamp !== false;
    const ville = (b.ville || '').toUpperCase();
    const date = dateFr(opts.date);

    return `<section class="bulletin" style="--bl-color:${esc(b.couleur)}">
      <header class="bl-head">
        <div class="bl-left"><b>${esc(b.ministere)}</b>${b.ire ? `<br>IRE : ${esc(b.ire)}` : ''}${b.dep ? `<br>DEP/DCE : ${esc(b.dep)}` : ''}</div>
        <div class="bl-center"><div class="bl-pays">${esc(b.pays)}</div><div class="bl-devise">${esc(b.devise)}</div><div class="bl-line"></div></div>
        <div class="bl-right"></div>
      </header>
      <div class="bl-school">
        <div class="bl-flag"><i></i><i></i><i></i></div>
        <div class="bl-schoolname"><b>${esc((s.school || '').toUpperCase())}</b>${b.slogan ? `<span>${esc(b.slogan)}</span>` : ''}</div>
        <div class="bl-logo ${b.logo ? 'bl-logo-img' : ''}"></div>
      </div>
      <div class="bl-rule"></div>
      <h1 class="bl-title">${TITLES[d.kind]}</h1>
      <div class="bl-id">
        <div class="bl-photo">${AVATAR}</div>
        <dl class="bl-idl">
          <dt>Matricule :</dt><dd class="bl-mat"><b>${esc(stu.matricule)}</b></dd>
          <dt>Nom :</dt><dd>${esc(stu.nom)}</dd>
          <dt>Prénom :</dt><dd>${esc(stu.prenom)}</dd>
          <dt>Né(e) le :</dt><dd>${esc(naissance)}</dd>
        </dl>
        <dl class="bl-idr">
          <dt>Évaluation :</dt><dd>${esc(d.periodLabel)}</dd>
          <dt>Année scolaire :</dt><dd>${esc(s.year)}</dd>
          <dt>Classe :</dt><dd>${esc(s.classe)}</dd>
        </dl>
      </div>
      <table class="bl-table ${d.rows.length > 10 ? 'dense' : ''}">
        <thead><tr><th style="width:7%">N</th><th>MATIÈRES</th><th style="width:17%">COEFFICIENT</th><th style="width:13%">NOTES</th><th style="width:25%">APPRÉCIATION</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr><td></td><td class="subj">TOTAUX</td><td class="c">${d.totalCoef ? EC.fmtGrade(d.totalCoef) : ''}</td><td class="c">${(d.kind === 'month' || d.kind === 'compo') && d.totalCoef ? EC.fmt(d.totalPoints, d.totalPoints % 1 ? 2 : 0) : ''}</td><td></td></tr></tfoot>
      </table>
      <div class="bl-sum">
        <div><span>MOYENNE GÉNÉRALE :</span> <b>${d.hasData ? EC.fmt(d.avg) + ' / 20' : ''}</b></div>
        <div><span>RANG :</span> <b>${esc(rank)}</b></div>
        <div><span>APPRÉCIATION :</span> <b>${esc(d.appreciation)}</b></div>
        <div><span>MENTION :</span> <b>${esc(d.mention)}</b></div>
        ${d.kind === 'final' ? `<div class="wide"><span>DÉCISION DU CONSEIL :</span> <b>${esc(d.decision)}</b></div>` : ''}
      </div>
      <div class="bl-date">${esc(ville ? ville + ', le ' : 'Le ')}${esc(date)}</div>
      <div class="bl-sign">
        <div class="bl-parent">PARENT/TUTEUR(RICE)</div>
        <div class="bl-dir"><div class="bl-dirtitle">${esc(b.signataire)}</div>
          ${withStamp && b.cachet ? '<div class="bl-cachet bl-cachet-img"></div>' : ''}
          ${withStamp && b.signature ? '<div class="bl-signature bl-signature-img"></div>' : ''}
        </div>
      </div>
    </section>`;
  };

  /**
   * Imprime (ou enregistre en PDF) une liste de bulletins déjà rendus en HTML.
   * Les pages sont placées dans un conteneur dédié, affiché uniquement à l'impression.
   */
  EC.printBulletins = async (pagesHtml, { title, pdf }) => {
    let box = document.getElementById('blPrint');
    if (!box) {
      box = document.createElement('div');
      box.id = 'blPrint';
      document.body.appendChild(box);
    }
    EC.injectBulletinImages();
    box.innerHTML = pagesHtml;
    document.body.classList.add('printing-bulletins');
    try {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      await new Promise((r) => setTimeout(r, 250)); // laisse décoder les images d'en-tête
      return pdf ? await EC.api.printPdf({ title, bulletin: true }) : await EC.api.printDialog({ bulletin: true });
    } finally {
      document.body.classList.remove('printing-bulletins');
      box.innerHTML = '';
    }
  };
})();
