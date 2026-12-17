(function () {
  'use strict';
  const EC = window.EC;

  EC.views.help = {
    title: 'Aide',

    render(root) {
      const t = EC.app.state.settings;
      const sw = (cls, txt) => `<span class="${cls}">${txt}</span>`;
      root.innerHTML = `
        <div class="card help" style="max-width:980px">
          <h2>Guide d'utilisation</h2>
          <h3>Les étapes</h3>
          <ol>
            <li><b>Paramètres</b> — école, classe, année, matières (12 maximum) et coefficients, seuil de réussite, mentions.</li>
            <li><b>Élèves</b> — un élève par ligne (500 maximum). Vous pouvez coller une liste copiée depuis Excel.</li>
            <li><b>Saisie des notes</b> — choisissez le mois (octobre → juin) et saisissez les notes sur 20. Moyenne, rang, mention et décision se calculent en direct.</li>
            <li><b>Trimestres et année</b> — rien à saisir : tout est calculé à partir des mois.</li>
            <li><b>Classement</b> — choisissez une période : ordre de mérite et statistiques de la classe.</li>
            <li><b>Fiche élève</b> — tous les résultats d'un élève sur une page, à enregistrer en PDF.</li>
            <li><b>Bulletins de notes</b> — bulletin officiel d'un mois, d'un trimestre ou de l'année. Choisissez « Un seul élève » ou « Toute la classe » (un bulletin par page A4), puis <i>Imprimer</i> ou <i>Enregistrer en PDF</i>. Enregistrer en PDF permet de vérifier les pages avant impression.</li>
            <li><b>Paramètres → Bulletin de notes</b> — IRE, DEP/DCE, devise, ville, titre du signataire, couleur du tableau, <b>logo</b>, <b>cachet</b> et <b>signature</b> (images PNG/JPEG ; le fond blanc devient transparent à l'impression). Les appréciations par note se règlent aussi dans Paramètres.</li>
          </ol>
          <h3>Règles de calcul</h3>
          <ul>
            <li><b>Moyenne du mois</b> = Σ(note × coefficient) ÷ Σ(coefficients des matières <i>notées</i>), arrondie à 2 décimales. Case vide = matière non comptée ; saisissez <b>0</b> pour un zéro.</li>
            <li><b>Moyenne du trimestre</b> = moyenne simple des moyennes mensuelles disponibles (un mois sans note est ignoré).</li>
            <li><b>Moyenne annuelle</b> = moyenne simple des moyennes des trimestres disponibles.</li>
            <li><b>Rang</b> : ordre décroissant ; deux élèves à égalité ont le même rang et le suivant saute un rang.</li>
            <li><b>Mention</b> : selon le tableau des mentions (Paramètres). <b>Décision</b> : selon le seuil de réussite (actuellement <b>${EC.fmtGrade(t.threshold)}/20</b>).</li>
          </ul>
          <h3>Couleurs des moyennes</h3>
          <div class="legend">${sw('band-fail', 'Sous le seuil')}${sw('band-pass', 'Passable')}${sw('band-fair', 'Assez bien')}${sw('band-good', 'Bien')}${sw('band-excellent', 'Très bien / Excellent')}</div>
          <p>Cases jaunes : à remplir. Cases grises : calcul automatique. Colonnes hachurées : matière non comptée (coefficient 0).</p>
          <h3>Raccourcis clavier</h3>
          <ul>
            <li><kbd>Entrée</kbd> / <kbd>↓</kbd> élève suivant · <kbd>↑</kbd> élève précédent · <kbd>←</kbd> <kbd>→</kbd> matière voisine · <kbd>Échap</kbd> annuler la saisie en cours</li>
            <li><kbd>Ctrl</kbd>+<kbd>V</kbd> coller un bloc de notes (ou une liste d'élèves) copié depuis Excel</li>
            <li><kbd>Ctrl</kbd>+<kbd>1</kbd> … <kbd>8</kbd> changer d'écran · <kbd>Ctrl</kbd>+<kbd>O</kbd> importer · <kbd>Ctrl</kbd>+<kbd>E</kbd> exporter · <kbd>Ctrl</kbd>+<kbd>P</kbd> PDF · <kbd>Ctrl</kbd>+<kbd>S</kbd> sauvegarde</li>
          </ul>
          <h3>Vos données</h3>
          <p>Tout est enregistré automatiquement sur votre ordinateur, sans connexion Internet. Une sauvegarde est créée chaque jour ; vous pouvez aussi en créer, en exporter et en restaurer dans « Données et sauvegardes ».</p>
          <h3>Problème ?</h3>
          <p>Ouvrez le menu <b>Aide → Ouvrir le dossier des journaux</b> et joignez le fichier <code>main.log</code> à votre demande. Les journaux ne contiennent aucun nom d'élève.</p>
        </div>`;
    },
  };
})();
