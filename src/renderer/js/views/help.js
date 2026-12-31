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
            <li><b>Paramètres</b> — nom de l'école et année. Choisissez un <b>cycle</b> (maternelle, primaire, collège, lycée SM / SE / SS) : ajoutez ses <b>classes</b> et ses <b>matières avec coefficients</b>. Les matières d'un cycle s'appliquent automatiquement à toutes ses classes.</li>
            <li><b>Rechercher un élève</b> — la barre « Rechercher un élève » (menu de gauche, ou <kbd>Ctrl</kbd>+<kbd>K</kbd>) trouve un élève de <b>toute l'école</b> par son <b>matricule</b> ou son nom, quelle que soit sa classe. <kbd>Entrée</kbd> ouvre sa fiche ; <kbd>Ctrl</kbd>+<kbd>Entrée</kbd> ou le bouton « Bulletin » ouvre son bulletin.</li>
            <li><b>Choisir la classe</b> — le sélecteur « Classe » en haut du menu de gauche change la classe de tous les écrans.</li>
            <li><b>Élèves</b> — un élève par ligne (500 maximum par classe). Vous pouvez coller une liste copiée depuis Excel. Chaque élève doit avoir un <b>matricule unique</b> (imprimé sur son bulletin) : un matricule du type 26-0001 est proposé automatiquement, et « Générer les matricules manquants » complète ceux qui manquent.</li>
            <li><b>Saisie des notes</b> — maternelle et primaire : 3 compositions (décembre, mars, juin). Collège et lycée : un onglet par mois, d'octobre à juin. Les notes sont sur 20. Un chiffre « 5/7 » dans la colonne Moyenne indique des notes manquantes : <b>chaque élève doit avoir une note dans chaque matière</b> pour avoir une moyenne.</li>
            <li><b>Résultats</b> — maternelle/primaire : compositions et note finale ; collège/lycée : semestre 1, semestre 2 et moyenne de fin d'année. Rien à saisir, tout est calculé. Les élèves sont classés par <b>ordre de mérite</b> (rang 1 en premier). Boutons <i>Imprimer</i>, <i>PDF</i> et <i>Excel</i>.</li>
            <li><b>Classement</b> — ordre de mérite pour n'importe quelle période (chaque mois, composition, semestre, fin d'année), à imprimer ou exporter.</li>
            <li><b>Fiche élève</b> — tous les résultats d'un élève sur une page, à enregistrer en PDF.</li>
            <li><b>Bulletins de notes</b> — choisissez la période (mois, composition, semestre ou fin d'année), puis « Un seul élève » ou « Toute la classe » (un bulletin par page A4, en ordre de mérite par défaut ; le matricule figure sur chaque bulletin), et <i>Imprimer</i> ou <i>Enregistrer en PDF</i>.</li>
            <li><b>Paramètres → Bulletin de notes</b> — IRE, DEP/DCE, devise, ville, titre du signataire, couleur du tableau, <b>logo</b>, <b>cachet</b> et <b>signature</b>.</li>
            <li><b>Données et sauvegardes</b> — importer un classeur Excel comme nouvelle classe, exporter une classe, et <b>exporter toute l'école</b> (Excel ou JSON) pour l'envoyer à une autre base de données.</li>
          </ol>
          <h3>Règles de calcul</h3>
          <ul>
            <li><b>Maternelle et primaire</b> — Compo 1 = décembre, Compo 2 = mars, Compo 3 = juin. Moyenne d'une compo = somme des notes ÷ nombre de matières. Note finale = somme des moyennes des compos ÷ nombre de compos.</li>
            <li><b>Collège et lycée</b> — Moyenne du mois = somme des notes ÷ nombre de matières. Janvier = Compo 1, juin = Compo 2.
              <br><b>Semestre 1</b> = (2 × Compo 1 + moyenne des mois octobre, novembre, décembre) ÷ 3.
              <br><b>Semestre 2</b> = (2 × Compo 2 + moyenne des mois février, mars, avril, mai) ÷ 3. « Moyenne des mois » = la moyenne des moyennes mensuelles ; sans cela le résultat dépasserait 20.
              <br><b>Fin d'année</b> = (semestre 1 + semestre 2) ÷ 2.</li>
            <li><b>Coefficients</b> — par défaut, les notes sont multipliées par le coefficient de la matière (somme pondérée ÷ somme des coefficients). Dans Paramètres, décochez « Pondérer par les coefficients » pour un calcul simple (somme ÷ nombre de matières) ; c'est identique quand tous les coefficients valent 1. Un coefficient 0 retire la matière du calcul.</li>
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
