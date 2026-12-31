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

- **Import** (`Ctrl+O`) : lit les onglets *Parametre*, *Inscription* et *Octobre → Juin* d'un classeur « NOTE … » ou d'un export Ecolerr. Le classeur devient une **nouvelle classe** (vous choisissez le cycle et le nom) ; les autres classes ne sont jamais modifiées et une sauvegarde automatique précède l'import. Les notes d'un mois que le cycle n'utilise pas (octobre au primaire, par exemple) ne sont pas reprises (avertissement affiché). Si le cycle a déjà des matières, celles du classeur sont rapprochées par nom.
  Dans *Inscription*, les titres de colonnes sont reconnus avec souplesse (Genre, Né(e) le, Contact, Père/Mère…) et les dates « 12/03/2013 » sont comprises. Le résumé d'import indique combien d'élèves ont chaque information.
- **Export d'une classe** (`Ctrl+E`) : classeur avec les résultats calculés (valeurs), ré-importable. Les feuilles dépendent du cycle (compositions + note finale, ou mois + semestres + fin d'année) plus *Classement*.
- **Export de toute l'école** (menu Fichier ou écran « Données et sauvegardes ») : fichier **Excel** (feuille *LisezMoi* + une feuille par table) ou **JSON**, à envoyer à une autre base de données.

## Base de données de l'école (export)

Cinq tables, les mêmes en Excel (en-têtes français) et en JSON (clés anglaises stables, `snake_case`) :

| Table | Contenu |
| --- | --- |
| `classes` | une ligne par classe : identifiant, nom, cycle, titulaire |
| `subjects` | matières et coefficients de chaque cycle |
| `students` | une ligne par élève : classe, matricule, nom, prénom, sexe, naissance (AAAA-MM-JJ), lieu, parent, téléphone, observations |
| `grades` | une ligne par note : élève, matière, période, note |
| `results` | une ligne par élève et par période : moyenne, rang, mention, décision |

Les identifiants relient les tables entre elles. Le contenu complet est décrit dans la feuille *LisezMoi* de l'export Excel.

## Règles de calcul

- **Maternelle et primaire** : Compo 1 = décembre, Compo 2 = mars, Compo 3 = juin. Moyenne d'une compo = notes ÷ nombre de matières ; note finale = somme des moyennes des compos ÷ nombre de compos passées.
- **Collège et lycée** : moyenne d'un mois = notes ÷ nombre de matières ; janvier = Compo 1, juin = Compo 2. Semestre 1 = (2 × Compo 1 + moyenne des mois octobre–décembre) ÷ 3 ; semestre 2 = (2 × Compo 2 + moyenne des mois février–mai) ÷ 3 ; fin d'année = (S1 + S2) ÷ 2.
- **Coefficients** : par défaut les notes sont pondérées (Σ note × coef ÷ Σ coef) ; l'option « Pondérer par les coefficients » se décoche par cycle. Résultat identique quand tous les coefficients valent 1.
- **Exigence** : une moyenne n'existe que si l'élève a une note dans **toutes** les matières comptées (coefficient > 0) ; un semestre exige la compo et tous ses mois ; la fin d'année exige les deux semestres.
- Rang : ordre décroissant, ex æquo partagent le rang (1, 2, 2, 4…). Mention : dernière tranche dont le seuil est ≤ moyenne. Décision : moyenne ≥ seuil.
- Arrondi à 2 décimales.

## Matricules et recherche

- Le matricule d'un élève est imprimé sur son bulletin et figure dans les exports. Il doit être **unique dans toute l'école** ; Ecolerr signale les doublons.
- Un élève ajouté reçoit automatiquement un matricule de la forme `AA-NNNN` (`26-0001` pour l'année 2026-2027). « Générer les matricules manquants » (écran Élèves) complète les autres ; à l'impression d'un bulletin sans matricule, Ecolerr propose de le générer. Les matricules existants ne sont jamais modifiés.
- La barre **Rechercher un élève** (`Ctrl+K`) cherche dans toutes les classes : matricule exact d'abord, puis matricule partiel, puis nom ou prénom (accents et majuscules sans importance ; « 260001 » trouve « 26-0001 »).

## Ordre de mérite

Les résultats (écran Résultats), le classement, les bulletins de toute la classe, les feuilles *Semestre 1 / Semestre 2 / Note Finale* (ou *Note Finale* au primaire) de l'export Excel et la table `results` de l'export de l'école sont triés par rang : rang 1 en premier, élèves sans moyenne à la fin. Les feuilles de saisie (mois, compositions) et *Inscription* gardent l'ordre d'inscription pour pouvoir être ré-importées. Dans l'écran Résultats, la case « Ordre de mérite » permet de revenir à l'ordre d'inscription.

## Mise à jour depuis la version 1

Au premier lancement de la version 1.1, les données de la version 1 (une seule classe) sont converties automatiquement : la classe devient une classe du **primaire** (6ème année) avec ses matières, élèves et notes. Une sauvegarde est faite avant la conversion. Une classe ne peut pas être déplacée d'un cycle à l'autre ; au besoin, exportez-la en Excel et ré-importez-la dans le bon cycle.

## Bulletins de notes

- Écran **Bulletins de notes** : période (mois, composition, semestre, fin d'année), un seul élève ou toute la classe, date, cachet/signature activables.
- Un bulletin par page A4 ; pour une composition, un semestre ou la fin d'année, la colonne « Notes » affiche la note de chaque matière sur la période, et la moyenne générale, le rang et la mention sont ceux du calcul officiel.
- Logo, cachet et signature sont enregistrés dans les données (donc dans les sauvegardes). Les élèves sans moyenne sont ignorés en impression de classe, sauf si l'option « Inclure les élèves sans note » est cochée.
