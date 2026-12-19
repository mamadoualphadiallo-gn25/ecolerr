# Développement, compilation et publication

## Architecture

| Couche | Fichiers | Rôle |
|---|---|---|
| Moteur | `src/core/engine.js`, `schema.js`, `dbexport.js` | Calculs par cycle (modèles de périodes compo3 / semestres), modèle de données école (v2, migration depuis v1), tables d'export base de données. Sans dépendance, partagé par l'interface et le processus principal. |
| Principal | `src/main/*.js` | Fenêtres (écran de démarrage + fenêtre principale), menu, IPC sécurisé, stockage atomique (`store.js`), Excel (`excel.js`), PDF, journal, auto-test (`selftest.js`). |
| Interface | `src/renderer/` | HTML/CSS/JS sans framework ; un fichier par écran dans `js/views/`. |

Sécurité Electron : `contextIsolation`, `sandbox`, pas de `nodeIntegration`, CSP stricte, navigation et ouverture de fenêtres bloquées, permissions web refusées, IPC limité à des canaux explicites, toute donnée validée par `schema.js` avant écriture.

## Choix de technologie

Electron a été retenu parce que l'application n'avait pas de code existant (le « projet » était un classeur Excel) : interface riche, génération d'un `.exe` portable et d'un installateur NSIS sur les machines Windows de GitHub Actions, aucune dépendance système pour l'utilisateur final. Les données sont dans un fichier JSON (pas de base native à compiler) : au maximum 500 élèves × 12 matières × 9 mois.

## Compilation locale (poste Windows)

Prérequis : Node.js 22 ou plus récent.

```
npm install
npm test            # tests (calculs, stockage, Excel)
npm start           # lance l'application
npm run dist        # génère dist\Ecolerr-Setup.exe et dist\Ecolerr-Portable.exe
npm run smoke       # auto-test de l'application (résultat dans la console)
```

## GitHub Actions

Workflow : `.github/workflows/build-windows.yml` (runner `windows-latest`). À chaque push sur `main` ou `feature/**`, pull request vers `main`, ou lancement manuel :

1. récupération du code, installation de Node 22 et des dépendances ;
2. tests unitaires (`npm test`) ;
3. compilation (`electron-builder`) : installateur NSIS + exécutable portable ;
4. **auto-test de l'application empaquetée** : version décompressée, portable, puis **installation silencieuse → test de l'application installée → désinstallation** (vérifie aussi que les données survivent à la désinstallation) ;
5. empreintes SHA-256 et publication des fichiers comme **artefacts** téléchargeables (onglet *Actions* → exécution → *Artifacts*).

L'auto-test (`--smoke-test`) vérifie : chargement de l'interface sans erreur JavaScript, navigation dans les 9 écrans, moteur de calcul, stockage (écriture/relecture/sauvegarde), export puis import Excel, génération d'un PDF.

## Publier une version (Release)

1. Mettre à jour `version` dans `package.json`, committer, fusionner sur `main`.
2. Créer et pousser le tag : `git tag v1.0.1 && git push origin v1.0.1`.
   - ou : onglet *Actions* → *Build Windows* → *Run workflow* → renseigner `release_tag`.
3. Le workflow compile, teste puis crée la Release GitHub avec `Ecolerr-Setup.exe`, `Ecolerr-Portable.exe` et `SHA256SUMS.txt`.

## Signature de code

Les exécutables ne sont pas signés (aucun certificat). Pour supprimer l'avertissement SmartScreen, il faut un certificat de signature de code (ajouter ses secrets au dépôt et la configuration `win.certificateFile` / `win.signtoolOptions` d'electron-builder).

## Linux / macOS (non testé)

`electron-builder.yml` contient, en commentaire, des cibles Linux (AppImage) et macOS (dmg). Elles n'ont pas été construites ni testées ; une matrice de compilation pourra être ajoutée au workflow le moment venu.

## Tests

`npm test` exécute `node --test tests/*.test.js` :

- `engine.test.js` compare le moteur aux **valeurs réellement calculées par Excel** (jeu de test anonymisé, 187 élèves : compo 1 du primaire) et vérifie les règles des cycles (semestres, exigence de notes complètes), la migration v1→v2 et les limites ;
- `dbexport.test.js` : tables de la base de l'école ;
- `store.test.js` : écriture atomique, récupération après corruption, sauvegardes, rotation, restauration ;
- `excel.test.js` : import du classeur d'origine anonymisé comme nouvelle classe, export puis ré-import (primaire et collège), export de l'école en Excel/JSON (exécuté quand `exceljs` est installé, donc toujours en CI).
