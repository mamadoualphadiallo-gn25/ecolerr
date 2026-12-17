# Ecolerr

Logiciel de **gestion scolaire** pour Windows : inscription des élèves, saisie des notes mois par mois, moyennes par trimestre et par année, rangs, mentions, décisions, classements, statistiques de classe et fiches de résultats individuelles.

Ecolerr reprend et remplace le classeur Excel « NOTE … » (onglets *Parametre, Inscription, Octobre → Juin, Trimestres, Note Finale, Classement, Fiche élève*) en conservant **exactement les mêmes règles de calcul**.

## Télécharger et installer

1. Ouvrez la page **[Releases](https://github.com/mamadoualphadiallo-gn25/ecolerr/releases)** du dépôt.
2. Téléchargez **`Ecolerr-Setup.exe`** (installateur) ou **`Ecolerr-Portable.exe`** (sans installation).
3. Lancez le fichier. Windows 10 ou 11 (64 bits) ; rien d'autre à installer.

> Les programmes ne sont pas signés numériquement : Windows SmartScreen peut afficher « Windows a protégé votre ordinateur ». Cliquez sur **Informations complémentaires → Exécuter quand même**.

Détails : [docs/INSTALLATION.md](docs/INSTALLATION.md).

## Utilisation en bref

1. **Paramètres** : école, classe, année, matières et coefficients (12 max), seuil de réussite, mentions.
2. **Élèves** : un élève par ligne (500 max) ; collage possible depuis Excel.
3. **Saisie des notes** : choisir le mois, saisir les notes sur 20 ; moyenne, rang, mention et décision sont calculés en direct.
4. **Trimestres et année**, **Classement**, **Fiche élève** : automatiques ; export PDF et Excel.
5. **Bulletins de notes** : bulletin officiel (mensuel, trimestriel ou annuel) avec en-tête, logo, **cachet et signature** ; impression ou PDF pour **un élève** ou pour **toute la classe** (un bulletin par page A4).
6. **Importer mon classeur Excel** (Fichier → Importer, `Ctrl+O`) pour reprendre une classe existante.

Aide intégrée : menu **Aide** (`F1`).

## Vos données

- Stockées **sur votre ordinateur** dans `%APPDATA%\Ecolerr` (aucun envoi sur Internet).
- Enregistrement automatique, sauvegarde quotidienne automatique, sauvegarde/restauration manuelles.
- **Conservées** lors d'une mise à jour ou d'une désinstallation.

Détails : [docs/DONNEES.md](docs/DONNEES.md).

## Pour les développeurs

- Technologie : Electron (interface HTML/CSS/JS sans framework), moteur de calcul indépendant testé, stockage JSON atomique, `exceljs` pour Excel.
- Compilation locale, GitHub Actions, publication d'une version : [docs/DEVELOPPEMENT.md](docs/DEVELOPPEMENT.md).

```
src/core/       moteur de calcul (engine.js) et validation des données (schema.js)
src/main/       processus principal Electron : fenêtres, stockage, sauvegardes, Excel, PDF
src/renderer/   interface (écrans dans js/views/)
tests/          tests automatiques (node --test)
build/          icônes
.github/        workflow de compilation Windows
```
