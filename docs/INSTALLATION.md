# Installation, lancement, mise à jour, désinstallation

## Prérequis

- Windows 10 ou Windows 11, 64 bits.
- Aucun autre logiciel : le paquet contient tout ce qu'il faut (pas de Node.js, pas de Python).
- Environ 300 Mo d'espace disque pour l'installation ; quelques Mo pour les données.
- Une connexion Internet n'est nécessaire que pour télécharger le logiciel.

## Installer (recommandé)

1. Téléchargez `Ecolerr-Setup.exe` depuis la page *Releases* du dépôt.
2. Double-cliquez dessus. Si SmartScreen s'affiche : **Informations complémentaires → Exécuter quand même** (le programme n'est pas signé numériquement).
3. Choisissez le dossier d'installation (ou gardez celui proposé) puis validez.
4. Ecolerr se lance ; des raccourcis sont créés sur le Bureau et dans le menu Démarrer.

L'installation est faite pour l'utilisateur courant (pas besoin d'être administrateur).

Installation silencieuse (déploiement sur plusieurs postes) :

```
Ecolerr-Setup.exe /S /D=C:\Ecolerr
```

## Version portable

Téléchargez `Ecolerr-Portable.exe` et lancez-le directement (clé USB possible). Les données sont tout de même enregistrées dans `%APPDATA%\Ecolerr` de l'ordinateur utilisé.

## Premier lancement

- Pour reprendre une classe existante : **Importer mon classeur Excel** (`Ctrl+O`) ; elle devient une nouvelle classe du cycle choisi.
- Sinon : **Paramètres** → ajoutez vos classes et vos matières dans chaque cycle (maternelle, primaire, collège, lycée SM/SE/SS).

## Mettre à jour

1. Téléchargez le nouveau `Ecolerr-Setup.exe` depuis *Releases* (menu **Aide → Rechercher une mise à jour** ouvre la page).
2. Lancez-le : il remplace l'ancienne version. **Vos données sont conservées.**
3. Par précaution, créez une sauvegarde avant (`Ctrl+S`).
4. De la version 1.0 à la version 1.1 : vos données (une classe) sont converties automatiquement en école ; la classe devient une classe du **primaire** et une copie de l'ancien fichier est placée dans le dossier des sauvegardes (nom contenant « avant-mise-a-jour »).

## Désinstaller

*Paramètres Windows → Applications → Ecolerr → Désinstaller* (ou le raccourci « Désinstaller Ecolerr »).

Le programme est supprimé ; **vos données restent** dans `%APPDATA%\Ecolerr` pour une éventuelle réinstallation. Pour les effacer définitivement, supprimez ce dossier vous-même.

## Problèmes courants

| Symptôme | Solution |
|---|---|
| « Windows a protégé votre ordinateur » | Programme non signé : *Informations complémentaires → Exécuter quand même*. |
| L'antivirus bloque ou supprime le fichier | Vérifiez l'empreinte avec `SHA256SUMS.txt` (`certutil -hashfile Ecolerr-Setup.exe SHA256`), puis ajoutez une exception. |
| Rien ne se passe au double-clic | Ecolerr est peut-être déjà ouvert (une seule fenêtre à la fois) : regardez la barre des tâches. |
| « Enregistrement impossible » | Disque plein ou dossier protégé : libérez de la place ; l'indicateur en bas à gauche réessaie automatiquement. |
| Données illisibles après un arrêt brutal | Ecolerr restaure automatiquement la copie précédente ou la dernière sauvegarde et vous le signale par un bandeau. |
| Autre problème | Menu **Aide → Ouvrir le dossier des journaux** et joindre `main.log` (aucun nom d'élève n'y figure). |
