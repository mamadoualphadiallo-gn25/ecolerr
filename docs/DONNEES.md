# Données, sauvegarde et restauration

## Où sont les données ?

`%APPDATA%\Ecolerr` (menu **Fichier → Ouvrir le dossier des données**) :

| Élément | Rôle |
|---|---|
| `ecolerr-data.json` | Données courantes (élèves, notes, paramètres). |
| `ecolerr-data.json.bak` | Version précédente, filet de sécurité. |
| `backups\` | Sauvegardes datées (`.ecolerr-backup`). |
| `logs\main.log` | Journal technique (sans nom d'élève). |

Les données ne quittent jamais l'ordinateur.

## Enregistrement

Chaque modification est enregistrée automatiquement (moins d'une seconde après la saisie) et à la fermeture. L'indicateur en bas à gauche affiche « Enregistré ». L'écriture est **atomique** : une coupure de courant ne peut pas laisser un fichier à moitié écrit.

## Sauvegardes

- **Automatique** : une par jour au plus (au démarrage et à la fermeture) ; les 40 plus récentes sont conservées.
- **Manuelle** : `Ctrl+S` ou *Données et sauvegardes → Créer une sauvegarde maintenant*.
- **Copie ailleurs** (clé USB, autre disque) : *Enregistrer une copie ailleurs…*

## Restauration

*Données et sauvegardes* → bouton **Restaurer** en face d'une sauvegarde, ou **Restaurer depuis un fichier…**. Avant toute restauration (ou tout import Excel), Ecolerr crée une sauvegarde de l'état actuel : on peut toujours revenir en arrière.

## Récupération automatique

Si le fichier principal est illisible, Ecolerr utilise dans l'ordre la copie précédente puis la dernière sauvegarde valide, conserve le fichier abîmé (`ecolerr-data.corrompu-…`) et affiche un bandeau d'information.

## Importer / exporter Excel

- **Import** (`Ctrl+O`) : lit les onglets *Parametre*, *Inscription* et *Octobre → Juin* d'un classeur « NOTE … ». Seules les saisies sont reprises ; les moyennes, rangs, etc. sont recalculés. Un résumé et d'éventuels avertissements s'affichent avant de confirmer ; les données actuelles ne sont remplacées qu'après confirmation (et sauvegarde automatique).
  Dans *Inscription*, les titres de colonnes sont reconnus avec souplesse (Genre, Né(e) le, Contact, Père/Mère…, accents et majuscules sans importance) et les dates écrites « 12/03/2013 » sont comprises. Le résumé d'import indique combien d'élèves ont chaque information (sexe, naissance, lieu, parent, téléphone, observations) : si une colonne est vide dans le fichier, rien ne peut être repris, et ces champs se saisissent dans *Élèves*.
- **Export** (`Ctrl+E`) : classeur complet avec les résultats calculés (valeurs, sans formules), ré-importable dans Ecolerr. L'onglet *Inscription* contient toutes les informations des élèves (vraies dates Excel `jj/mm/aaaa`, téléphones en texte, filtre sur l'en-tête).

## Règles de calcul (identiques au classeur)

- Moyenne du mois = Σ(note × coef) ÷ Σ(coef des matières notées), arrondie à 2 décimales. Case vide = non comptée ; 0 = un zéro.
- Trimestre = moyenne simple des moyennes mensuelles disponibles ; année = moyenne simple des trimestres disponibles.
- Rang : ordre décroissant, ex æquo partagent le rang (1, 2, 2, 4…).
- Mention : dernière tranche dont le seuil est ≤ moyenne. Décision : moyenne ≥ seuil de réussite.

## Bulletins de notes

- Écran **Bulletins de notes** : période (mois, trimestre, année), un seul élève ou toute la classe, date, cachet/signature activables.
- Un bulletin par page A4 ; pour un trimestre ou l'année, la colonne « Notes » affiche la moyenne de chaque matière sur la période, et la moyenne générale, le rang et la mention sont ceux du calcul officiel.
- Logo, cachet et signature sont enregistrés dans les données (donc dans les sauvegardes). Les élèves sans moyenne sont ignorés en impression de classe, sauf si l'option « Inclure les élèves sans note » est cochée.
