# Ecolerr

Logiciel de **gestion scolaire** pour Windows, pour **toute l'école** : maternelle, primaire, collège et lycée (options SM, SE, SS). Plusieurs classes par cycle, matières et coefficients par cycle, saisie des notes, moyennes, rangs, mentions, décisions, classements par ordre de mérite, bulletins officiels (un élève ou toute la classe) et **export de la base de l'école** (Excel ou JSON) pour l'envoyer à un autre système.

Méthodes de calcul par cycle :

- **Maternelle et primaire** : 3 compositions par an (décembre, mars, juin) ; note finale = moyenne des moyennes des compositions.
- **Collège et lycée** : une note par matière et par mois (octobre → juin) ; janvier = Compo 1, juin = Compo 2 ; moyennes de semestre puis moyenne de fin d'année.

## Télécharger et installer

1. Ouvrez la page **[Releases](https://github.com/mamadoualphadiallo-gn25/ecolerr/releases)** du dépôt.
2. Téléchargez **`Ecolerr-Setup.exe`** (installateur) ou **`Ecolerr-Portable.exe`** (sans installation).
3. Lancez le fichier. Windows 10 ou 11 (64 bits) ; rien d'autre à installer.

> Les programmes ne sont pas signés numériquement : Windows SmartScreen peut afficher « Windows a protégé votre ordinateur ». Cliquez sur **Informations complémentaires → Exécuter quand même**.

Détails : [docs/INSTALLATION.md](docs/INSTALLATION.md).

## Utilisation en bref

1. **Paramètres** : école, année ; pour chaque cycle (et chaque option du lycée) : **classes** et **matières avec coefficients** (appliquées automatiquement à toutes les classes du cycle).
2. **Classe** : le sélecteur en haut du menu change la classe de tous les écrans.
3. **Élèves** (500 max par classe) ; collage possible depuis Excel.
4. **Saisie des notes** : compositions (maternelle/primaire) ou mois d'octobre à juin (collège/lycée).
5. **Résultats**, **Classement** (ordre de mérite par mois, composition, semestre ou fin d'année), **Fiche élève** : automatiques ; impression, PDF et Excel.
6. **Bulletins de notes** : par période, pour **un élève** ou **toute la classe** (un bulletin par page A4), avec en-tête, logo, **cachet et signature**.
7. **Recherche** : retrouvez un élève de toute l'école par son **matricule** ou son nom (`Ctrl+K`) ; chaque bulletin porte le matricule de l'élève.
8. **Données** : importer un classeur Excel comme nouvelle classe ; exporter une classe ; **exporter toute l'école** (Excel ou JSON).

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
src/core/       moteur de calcul (engine.js), données et migration (schema.js), export base de données (dbexport.js)
src/main/       processus principal Electron : fenêtres, stockage, sauvegardes, Excel, PDF
src/renderer/   interface (écrans dans js/views/)
tests/          tests automatiques (node --test)
build/          icônes
.github/        workflow de compilation Windows
```
