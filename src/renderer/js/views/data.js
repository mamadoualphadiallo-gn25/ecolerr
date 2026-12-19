(function () {
  'use strict';
  const EC = window.EC;

  const REASONS = { auto: 'Automatique', manuelle: 'Manuelle', 'avant-restauration': 'Avant une restauration', 'avant-import': 'Avant un import' };

  function size(n) {
    return n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' Ko';
  }

  async function afterRestore(r, what) {
    if (!r.ok) return EC.reportError(r);
    if (r.canceled) return;
    EC.setState(r.state);
    EC.toast(`Données restaurées${what ? ' (' + what + ')' : ''}.`, 'ok');
    EC.rerender();
    EC.refreshHeader();
  }

  EC.views.data = {
    title: 'Données et sauvegardes',

    async render(root) {
      const info = await EC.api.info();
      const list = await EC.api.listBackups();
      const backups = list.ok ? list.backups : [];
      const st = EC.app.state;

      root.innerHTML = `
        <div class="stack" style="max-width:1100px">
          <div class="grid-cards">
            <div class="card">
              <h2>Importer un classeur Excel</h2>
              <p class="lead">Reprend un classeur « NOTE… » (onglets <b>Parametre</b>, <b>Inscription</b>, mois <b>Octobre → Juin</b>) comme <b>nouvelle classe</b>, dans le cycle de votre choix. Les autres classes ne sont jamais modifiées ; tout est recalculé par Ecolerr.</p>
              <button class="btn primary" id="imp">${EC.icon('upload')} Importer un classeur…</button>
            </div>
            <div class="card">
              <h2>Exporter la classe affichée</h2>
              <p class="lead">Classeur Excel de la classe : paramètres, élèves, périodes de saisie, semestres ou compos, note finale et classement, avec les résultats calculés.</p>
              <button class="btn" id="exp">${EC.icon('download')} Exporter la classe vers Excel…</button>
            </div>
          </div>

          <div class="card">
            <h2>Exporter toute l'école (autre base de données)</h2>
            <p class="lead">Fichier à plat, facile à envoyer ou à charger dans une autre base : <b>Classes, Matières, Élèves, Notes</b> (une ligne par note) et <b>Résultats</b> (une ligne par élève et par période : moyenne, rang, mention, décision). Excel pour les tableurs et les bases classiques, JSON pour les applications.</p>
            <div class="row">
              <button class="btn primary" id="expDbx">${EC.icon('download')} Excel (.xlsx)</button>
              <button class="btn" id="expDbj">${EC.icon('download')} JSON (.json)</button>
            </div>
            <p class="hint">Le fichier contient les données personnelles des élèves : transmettez-le uniquement à des destinataires autorisés.</p>
          </div>

          <div class="card">
            <h2>Sauvegardes</h2>
            <p class="lead">Une sauvegarde automatique est créée au plus une fois par jour (les 40 plus récentes sont conservées). Les données sont aussi écrites en continu sur le disque.</p>
            <div class="row" style="margin-bottom:12px">
              <button class="btn primary" id="bk">${EC.icon('database')} Créer une sauvegarde maintenant</button>
              <button class="btn" id="bkx">${EC.icon('download')} Enregistrer une copie ailleurs…</button>
              <button class="btn" id="bkr">${EC.icon('restore')} Restaurer depuis un fichier…</button>
              <button class="btn" id="bkd">${EC.icon('folder')} Ouvrir le dossier</button>
            </div>
            ${
              backups.length
                ? `<ul class="list-plain">${backups
                    .map(
                      (b) => `<li><span><b>${EC.esc(new Date(b.date).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }))}</b> <span class="badge ${b.reason === 'auto' ? '' : 'ok'}">${EC.esc(REASONS[b.reason] || b.reason)}</span> <span class="hint">${size(b.size)}</span></span>
                      <button class="btn small" data-restore="${EC.esc(b.name)}">${EC.icon('restore', 15)} Restaurer</button></li>`
                    )
                    .join('')}</ul>`
                : '<p class="hint">Aucune sauvegarde pour le moment.</p>'
            }
          </div>

          <div class="card">
            <h2>Emplacement des données</h2>
            <dl class="stat-list" style="grid-template-columns:auto 1fr;text-align:left">
              <dt>Dossier</dt><dd style="text-align:left;font-weight:500;word-break:break-all">${EC.esc(info.dataDir)}</dd>
              <dt>Contenu actuel</dt><dd style="text-align:left;font-weight:500">${st.classes.length} classe(s), ${st.students.length} élève(s)</dd>
              <dt>Version</dt><dd style="text-align:left;font-weight:500">Ecolerr ${EC.esc(info.version)} — Electron ${EC.esc(info.electron)}</dd>
            </dl>
            <div class="row" style="margin-top:12px">
              <button class="btn" id="dd">${EC.icon('folder')} Ouvrir le dossier des données</button>
              <button class="btn" id="lg">${EC.icon('folder')} Ouvrir les journaux</button>
              <button class="btn" id="up">${EC.icon('download')} Rechercher une mise à jour</button>
            </div>
            <p class="hint">Désinstaller Ecolerr ne supprime pas ce dossier : vos données restent disponibles si vous réinstallez le logiciel.</p>
          </div>
        </div>`;

      root.querySelector('#imp').addEventListener('click', EC.importExcel);
      root.querySelector('#exp').addEventListener('click', () => EC.exportExcel());
      root.querySelector('#expDbx').addEventListener('click', () => EC.exportSchool('xlsx'));
      root.querySelector('#expDbj').addEventListener('click', () => EC.exportSchool('json'));
      root.querySelector('#bk').addEventListener('click', EC.backupNow);
      root.querySelector('#bkx').addEventListener('click', async () => {
        await EC.flush();
        const r = await EC.api.exportBackup();
        if (!r.ok) return EC.reportError(r);
        if (!r.canceled) EC.toast('Sauvegarde enregistrée : ' + r.file, 'ok');
      });
      root.querySelector('#bkr').addEventListener('click', async () => {
        const ok = await EC.confirm({
          title: 'Restaurer depuis un fichier ?',
          message: 'Les données actuelles seront remplacées par celles du fichier choisi. Une sauvegarde automatique de l\'état actuel est créée juste avant.',
          confirmText: 'Choisir un fichier…',
        });
        if (!ok) return;
        await EC.flush();
        afterRestore(await EC.api.restoreBackupFile(), '');
      });
      root.querySelector('#bkd').addEventListener('click', () => EC.api.openBackupDir());
      root.querySelector('#dd').addEventListener('click', () => EC.api.openDataDir());
      root.querySelector('#lg').addEventListener('click', () => EC.api.openLogs());
      root.querySelector('#up').addEventListener('click', () => EC.api.openReleases());
      root.querySelectorAll('[data-restore]').forEach((b) =>
        b.addEventListener('click', async () => {
          const ok = await EC.confirm({
            title: 'Restaurer cette sauvegarde ?',
            message: 'Les données actuelles seront remplacées. Une sauvegarde de l\'état actuel est créée juste avant, vous pourrez donc revenir en arrière.',
            confirmText: 'Restaurer',
            danger: true,
          });
          if (!ok) return;
          await EC.flush();
          afterRestore(await EC.api.restoreBackup(b.dataset.restore), 'sauvegarde du ' + new Date().toLocaleDateString('fr-FR'));
        })
      );
    },
  };
})();
