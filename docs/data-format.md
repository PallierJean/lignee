# Format des données

[← Documentation technique](DEVELOPMENT.md)

Référence des objets qu'échangent l'application, le serveur local, les sauvegardes
`.json` et les dépôts GitHub. Où ces données sont rangées : [Stockage](storage.md).

Conventions des tableaux :

- **Type** : `string`, `number`, `boolean`, `null`, `Date` (texte libre, voir [Date](#date)),
  `Place` (texte, voir [Lieu](#lieu)), `Image` (voir [Image](#image)), `Id` (identifiant, voir
  plus bas) ; `T[]` est une liste de `T`.
- **Requis** : ✅ toujours présent ; vide sinon. Un champ absent vaut une valeur vide.
- **GEDCOM** : balise correspondante à l'export et à l'import. `_XXX` est une balise propre à
  Lignée, ignorée par les autres logiciels.

Identifiants : texte de 1 à 200 caractères parmi `A-Z a-z 0-9 _ - . ~ : @ +` (`p_…` pour une
personne, `u_…` pour une union, `S…` pour une source). Un objet à l'identifiant invalide est ignoré à l'import.

## Sauvegarde (`Backup`)

L'enveloppe d'une sauvegarde `.json` et d'un fichier de `data/arbres/`.

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `format` | `"lignee"` | ✅ | Reconnaît une sauvegarde Lignée ; sinon le fichier est refusé |
| `version` | `number` | ✅ | Version du format, actuellement `3`. Une autre version est refusée (import, dépôt GitHub, mode fichier) : un fichier au format 1 ou 2 (d'avant Lignée 4.0, images dans les fiches) se convertit en l'ouvrant avec Lignée 4.1 ; en mode fichier, un arbre d'une version plus récente s'ouvre vide et en lecture seule, et le serveur ne l'écrase pas ni ne supprime ses photos |
| `name` | `string` | | Nom de l'arbre |
| `createdAt` | `number` | | Création de l'arbre, en millisecondes depuis 1970 |
| `exportedAt` | `string` | | Date de l'export, ISO 8601 |
| `people` | [`Person[]`](#personne-person) | ✅ | Les personnes |
| `unions` | [`Union[]`](#union-union) | ✅ | Les unions |
| `sources` | [`Source[]`](#source-source) | | Les documents cités, chacun une seule fois (format 2) |
| `media` | [`Media[]`](#galerie-media) | | La galerie de l'arbre : photos, lettres, cartes (format 3) |

```json
{
  "format": "lignee",
  "version": 3,
  "name": "Famille Bertrand (exemple)",
  "exportedAt": "2026-10-28T08:00:00.000Z",
  "people": [ … ],
  "unions": [ … ],
  "sources": [ … ],
  "media": [ … ]
}
```

## Personne (`Person`)

| Champ | Type | Requis | Description | GEDCOM |
| --- | --- | --- | --- | --- |
| `id` | `Id` | ✅ | Identifiant unique dans l'arbre | `@I…@` |
| `given` | `string` | | Prénoms | `NAME`, `GIVN` |
| `surname` | `string` | | Nom d'usage | `NAME` (`TYPE married` si différent du nom de naissance) |
| `maidenName` | `string` | | Nom de jeune fille d'une femme | premier `NAME` ; `_MARNM` reconnu à l'import |
| `sex` | `"M"` \| `"F"` \| `""` | | Sexe ; vide si non précisé | `SEX` |
| `birthDate` | `Date` | | Naissance | `BIRT DATE` |
| `birthPlace` | `Place` | | Lieu de naissance | `BIRT PLAC` |
| `deathDate` | `Date` | | Décès | `DEAT DATE` |
| `deathPlace` | `Place` | | Lieu de décès | `DEAT PLAC` |
| `deceased` | `boolean` | | Décédé, même sans date connue | `DEAT Y` |
| `occupation` | `string` | | Profession (traduite à l'affichage si connue) | `OCCU` |
| `situation` | [`Situation`](#situation-familiale) | | Situation familiale | `_SITU` |
| `situationDate` | `Date` | | Date du mariage ou du pacs, pour ces deux situations | `_SITU DATE` |
| `notes` | `string` | | Notes libres | `NOTE` |
| `fatherId` | `Id` \| `null` | | Père | `FAMC` |
| `motherId` | `Id` \| `null` | | Mère | `FAMC` |
| `photo` | `Image` | | Portrait, 256 × 320 pixels | non exporté |
| `events` | [`Event[]`](#événement-event) | | Autres événements | voir Événement |
| `citations` | [`Citation[]`](#citation-citation) | | Actes cités : renvois vers les sources partagées | `SOUR` sous chaque fait |
| `tasks` | [`Task[]`](#recherche-task) | | Recherches à faire sur cette personne | `_TODO` |
| `createdAt` | `number` | | Création de la fiche, en millisecondes depuis 1970 | |
| `updatedAt` | `number` | | Dernière modification, en millisecondes depuis 1970 | |
| `example` | `boolean` | | Fiche de la famille d'exemple (retirée par « Retirer les exemples ») | |

```json
{
  "id": "p_ex_07",
  "given": "Henri", "surname": "Bertrand", "maidenName": "", "sex": "M",
  "birthDate": "12/03/1932", "birthPlace": "Saint-Étienne (42)",
  "deathDate": "08/11/2004", "deathPlace": "Saint-Étienne (42)", "deceased": true,
  "occupation": "Ajusteur", "situation": "married", "situationDate": "1956", "notes": "",
  "fatherId": "p_ex_01", "motherId": "p_ex_02",
  "createdAt": 1793174000000, "updatedAt": 1793174000000
}
```

### Noms

`surname` est le nom d'usage. `maidenName` est le nom de jeune fille d'une femme
(facultatif) : affiché « DUPONT née FAURE » (sur les fiches de l'arbre, « née FAURE » passe
à la ligne sous le nom, à l'écran comme à l'impression), cherchable, et listé dans le registre
sous les deux noms. En GEDCOM, le nom de naissance est exporté en premier `NAME`,
le nom d'usage en second avec `TYPE married` ; à l'import, `_MARNM` est aussi reconnu.

### Situation familiale

| Valeur | Libellé |
| --- | --- |
| `single` | Célibataire |
| `cohabiting` | En concubinage |
| `pacs` | Pacsé(e) |
| `married` | Marié(e) |
| `remarried` | Remarié(e) |
| `separated` | Séparé(e) |
| `divorced` | Divorcé(e) |
| `widowed` | Veuf, veuve |

Dès qu'une personne a une union renseignée, la situation affichée suit sa dernière union : Veuve si
elle a pris fin par un décès ou si le conjoint est décédé, Divorcé, Séparée, Remarié à partir du
second mariage, En concubinage… Choisir Veuf, Divorcé ou Séparé marque la fin de la dernière union.
`situationDate` est la date ou l'année du mariage ou du pacs, saisie comme les autres dates ;
elle n'est demandée que pour ces deux situations. Le libellé s'accorde au sexe (« Mariée »).
En GEDCOM, elle est exportée dans une balise propre à Lignée, `_SITU` (avec `DATE`),
relue à l'import et ignorée par les autres logiciels.

### Recherche (`Task`)

Une recherche à faire sur la personne, comme les tâches de Heredis : « trouver le mariage vers 1850 à
Tulle », « demander l'acte de décès à la mairie de Brive ». Elle se gère dans la partie « Recherches »
de la fiche, et toutes celles de l'arbre se listent dans la vue **Recherches à faire** de l'espace
Analyse (voir [Espace Analyse](features/analysis.md#recherches-dune-fiche)). Modèle : `model/tasks.js`.

| Champ | Type | Requis | Description | GEDCOM (sous `_TODO`) |
| --- | --- | --- | --- | --- |
| `id` | `Id` | ✅ | Identifiant, unique sur la fiche (`t_…`) | |
| `text` | `string` | ✅ | Ce qu'il faut chercher, une ligne de 300 caractères au plus | `DESC` |
| `kind` | `"birth"` \| `"marriage"` \| `"death"` \| `"census"` \| `"military"` \| `"other"` | | Catégorie ; absente : non précisée | `_CAT` |
| `place` | `string` | | Lieu ou service d'archives, 120 caractères au plus (texte libre, pas un [Lieu](#lieu) contrôlé) | `_LOCL` |
| `done` | `boolean` | ✅ | Faite | `_CDATE` présent |
| `createdAt` | `number` | | Ajout, en millisecondes depuis 1970 | `DATE` |
| `doneAt` | `number` | | Fin, en millisecondes depuis 1970 ; seulement si `done` | `_CDATE` |

```json
"tasks": [
  { "id": "t_ex_01", "text": "Trouver l’acte de naissance d’Antoine vers 1895", "kind": "birth",
    "place": "Archives de l’Ardèche", "done": false, "createdAt": 1793174000000 },
  { "id": "t_ex_02", "text": "Consulter son registre matricule", "kind": "military", "place": "Annonay (07)",
    "done": true, "createdAt": 1793174000000, "doneAt": 1793260400000 }
]
```

Une fiche sans recherche n'a pas de champ `tasks` (pas de liste vide). Le champ est facultatif : une
sauvegarde d'avant les recherches s'ouvre telle quelle, sans changer la version du format (`3`), et
une version précédente de Lignée garde le champ sans l'afficher. Une tâche sans texte ou sans
identifiant est ignorée à la lecture (`cleanTask`).

**Fusion des sauvegardes GitHub** (`services/merge.js`) : la liste se fusionne tâche par tâche, par
`id`, et non comme une seule valeur. Une tâche ajoutée d'un côté est gardée ; supprimée d'un côté et
inchangée de l'autre, elle part ; ses champs se fusionnent comme ceux d'une fiche (cocher une tâche
ici et en ajouter une autre dans le dépôt n'est pas un conflit ; changer le texte de la même tâche des
deux côtés en est un). Les tâches de cet arbre gardent leur ordre, celles venues du dépôt suivent.
La fusion de deux fiches en doublon garde les recherches des deux, chacune une fois.

**GEDCOM** : il n'y a pas de recherche dans GEDCOM 5.5.1. Lignée écrit la balise `_TODO` sous `INDI`,
celle de Legacy Family Tree, aussi employée par RootsMagic et Ancestral Quest, avec leurs sous-balises :

```
1 _TODO
2 DESC Trouver l’acte de naissance d’Antoine vers 1895
2 _CAT birth
2 _LOCL Archives de l’Ardèche
2 DATE 28 OCT 2026
2 _CDATE 29 OCT 2026
```

`_CDATE` (date de fin, `Y` si elle est inconnue) marque une recherche faite. À l'import, le texte se
lit dans `DESC`, sur la ligne `_TODO` elle-même ou dans une `NOTE` ; la catégorie `_CAT`, texte libre
chez Legacy, est reconnue en français ou en anglais (« Census », « Recensement », « Armée »…), sinon
elle devient `other`. Les notes « À faire » de Gramps et les tâches de Heredis n'ont pas de forme
GEDCOM documentée ; Gramps signale `_TODO` à l'import comme une balise inconnue, sans erreur. Le choix de `_TODO`
plutôt que d'une `NOTE` évite de mêler les recherches aux notes de la personne dans les autres
logiciels. L'export CSV ne les reprend pas.

## Union (`Union`)

| Champ | Type | Requis | Description | GEDCOM |
| --- | --- | --- | --- | --- |
| `id` | `Id` | ✅ | Identifiant unique dans l'arbre | `@F…@` |
| `a` | `Id` | ✅ | Premier conjoint | `HUSB` / `WIFE` |
| `b` | `Id` | ✅ | Second conjoint | `HUSB` / `WIFE` |
| `citations` | [`Citation[]`](#citation-citation) | | Actes du mariage ou de l'union, vus des deux conjoints ; sans `fact` | `SOUR` sous `MARR` |
| `type` | `"married"` \| `"religious"` \| `"pacs"` \| `"cohabiting"` \| `"other"` | | Nature de l'union | `MARR TYPE` (libellé), `_UTYPE` (code) |
| `date` | `Date` | | Début | `MARR DATE` |
| `place` | `Place` | | Lieu | `MARR PLAC` |
| `end` | `"death"` \| `"divorce"` \| `"separation"` | | Comment elle a pris fin | `DIV`, sinon `_UEND` |
| `endDate` | `Date` | | Quand elle a pris fin | |
| `createdAt` | `number` | | Création, en millisecondes depuis 1970 | |
| `example` | `boolean` | | Union de la famille d'exemple | |

```json
{ "id": "u_ex_03", "a": "p_ex_05", "b": "p_ex_06", "type": "married", "date": "18/09/1956", "place": "Saint-Étienne (42)" }
```

Les enfants ne sont pas listés dans l'union : un enfant pointe vers ses parents par `fatherId`
et `motherId`.

`type` (facultatif) : `married`, `religious`, `pacs`, `cohabiting`, `other`. Si une union n'a pas
de type et que l'un des conjoints, dont c'est la dernière union, est indiqué Marié, Pacsé ou En
concubinage, le type en est déduit à l'affichage, et enregistré à la prochaine modification de sa fiche.
`end` (facultatif) dit comment l'union a pris fin : `death` (veuvage), `divorce`, `separation`, et `endDate`
quand. En GEDCOM : `DIV` pour un divorce, `_UEND` (propre à Lignée) pour les autres.

Une personne peut enchaîner autant d'unions que nécessaire, chacune avec son type, ses dates et ses
enfants. Avec plusieurs conjoints, la fiche propose « Ajouter un enfant avec… » pour chacun. Ni l'arbre
ni la fiche ne proposent d'ajouter un enfant à une personne qui a sûrement moins de 17 ans, aujourd'hui
ou à sa mort, ni un conjoint ou une union avant 15 ans, la majorité sexuelle (`isMinor`, `CHILD_AGE`,
`UNION_AGE`, d'après des dates certaines ; on se mariait jadis dès 15 ans). En GEDCOM : `TYPE` (libellé) et `_UTYPE` (code, propre à Lignée)
sous `MARR`. À l'import d'un autre logiciel, le type est déduit de `TYPE`, sinon laissé vide.

## Événement (`Event`)

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `id` | `Id` | ✅ | Identifiant, unique sur la fiche |
| `type` | voir ci-dessous | ✅ | Nature de l'événement |
| `label` | `string` | | Libellé, pour le type `other` |
| `date` | `Date` | | Date |
| `place` | `Place` | | Lieu |
| `note` | `string` | | Note |

| `type` | Événement | GEDCOM |
| --- | --- | --- |
| `baptism` | Baptême | `BAPM` (`CHR` reconnu à l'import) |
| `burial` | Inhumation | `BURI` |
| `cremation` | Crémation | `CREM` |
| `census` | Recensement | `CENS` |
| `residence` | Résidence | `RESI` |
| `occupation` | Profession | `OCCU` daté |
| `emigration` | Émigration | `EMIG` |
| `immigration` | Immigration | `IMMI` |
| `naturalization` | Naturalisation | `NATU` |
| `graduation` | Diplôme | `GRAD` |
| `retirement` | Retraite | `RETI` |
| `will` | Testament | `WILL` |
| `other` | Autre (avec `label`) | `EVEN` + `TYPE` |

Un baptême ou une inhumation reste un événement : il ne remplit pas la date de naissance ou de
décès. Une inhumation marque tout de même la personne comme décédée. Le champ Profession prend un
`OCCU` sans date, sinon le dernier daté ; les `OCCU` datés deviennent des événements.

## Source (`Source`)

Un document (acte, page de recensement, livret…), rangé une seule fois dans la liste `sources` de
la sauvegarde avec sa photo, et cité par une ou plusieurs fiches. Le modifier depuis une fiche le
modifie pour toutes celles qui le citent ; une source que plus personne ne cite est supprimée.
Dans le formulaire, « Ou citer un document déjà dans l'arbre » ajoute une citation d'une source existante.

| Champ | Type | Requis | Description | GEDCOM |
| --- | --- | --- | --- | --- |
| `id` | `Id` | ✅ | Identifiant, unique dans l'arbre | `@S…@` |
| `kind` | voir ci-dessous | | Nature de l'acte | `_KIND` |
| `title` | `string` | | Intitulé | `TITL` |
| `place` | `Place` | | Lieu de l'acte | `_PLAC` |
| `ref` | `string` | | Cote, numéro d'acte | `PAGE` |
| `note` | `string` | | Note ; une ligne « En français moderne : … » est la traduction, affichée à côté du document | `NOTE` |
| `photo` | `Image` | | Document, 1400 pixels de côté au plus | non exporté |
| `back` | `Image` | | Verso du document (second côté d'un contrat de mariage, d'un acte) ; seulement avec `photo` | non exporté |
| `text` | `Reading` | | Texte lu sur `photo` (voir ci-dessous) | non exporté |
| `backText` | `Reading` | | Texte lu sur `back` | non exporté |
| `tags` | `Tag[]` | | Archive (`kind` `family`) : personnes placées sur l'image, comme dans la [galerie](#galerie-media) ; les personnes identifiées sont celles qui la citent | non exporté |

`kind` : `birth`, `baptism`, `marriage`, `death`, `burial`, `census`, `military`, `notary`,
`family`, `book`, `web`, `other`.

`Reading` (texte lu par [la lecture des écritures anciennes](features/htr.md)) :
`{ of, model, date, lines: [{ box: [x, y, w, h], text, conf, ok? }] }`. `of` est l'image lue : si
l'image a été remplacée depuis, le texte ne compte plus. Quand le fichier de l'image change de nom ou
de forme (envoi au dépôt, ouverture depuis le dépôt, sauvegarde portable), `of` le suit. `box` est le cadre de la ligne en fractions de
l'image (0 à 1), `conf` la confiance la plus basse du modèle sur la ligne (0 à 1), `ok` une ligne
corrigée à la main.

```json
{ "of": "photos/Contrat-1a2b….jpg", "model": "ManuMcFrenchV3", "date": "2026-11-11",
  "lines": [{ "box": [0.14, 0.17, 0.18, 0.02], "text": "L'an mil huit cent", "conf": 0.97, "ok": true }] }
```

Les actes d'un mariage sont cités par l'union (`union.citations`), et non par la fiche d'un conjoint :
les deux conjoints les voient, et ils sont exportés une seule fois sous `MARR`. Une citation
`union:<id>` qui nomme une union dont la personne ne fait pas partie reste sur sa fiche.

## Citation (`Citation`)

Le renvoi d'une fiche vers une source, avec le fait qu'elle appuie.

| Champ | Type | Requis | Description | GEDCOM |
| --- | --- | --- | --- | --- |
| `id` | `Id` | ✅ | Identifiant, unique sur la fiche | |
| `source` | `Id` | ✅ | La [source](#source-source) citée | `SOUR @S…@` |
| `fact` | `string` | | Fait appuyé : `birth`, `death`, l'`id` d'un événement, `union:<id d'union>`, ou vide pour toute la fiche | source citée sous ce fait |
| `role` | `"father"` \| `"mother"` \| `"spouse"` \| `"witness"` | | Rôle de la personne dans l'acte ; absent : la personne concernée | `EVEN` puis `ROLE` (`FATH`, `MOTH`, `SPOU`, `(Witness)`) |

```json
"people": [
  { "id": "p_1", "given": "Jean", "citations": [{ "id": "c_1", "source": "S_mariage", "fact": "union:u_1" }] },
  { "id": "p_2", "given": "Marie", "citations": [{ "id": "c_2", "source": "S_mariage", "fact": "union:u_1" }] }
],
"sources": [
  { "id": "S_mariage", "kind": "marriage", "title": "Acte de mariage", "place": "Lyon", "ref": "n°12", "photo": "photos/acte-….jpg" }
]
```

## Import GEDCOM

Le GEDCOM décrit les actes sous chaque fait. À l'import, `fromDocuments` (`js/model/sources.js`) en
fait des sources partagées : deux documents identiques qui ont un numéro d'acte (`ref`) ou une image
deviennent une seule source ; un document sans l'un ni l'autre reste à part. Les actes d'un mariage
vont à l'union. L'identifiant d'une source importée vient de son contenu : importer deux fois donne
les mêmes sources.

## Galerie (`Media`)

Les images de l'arbre sont rangées à part, comme les unions : une fiche ne porte aucune image de
la galerie (seulement son portrait, `photo`). Le seul lien entre une image et une personne est
l'identification de la personne sur l'image (`tags`).

| Champ | Type | Requis | Description |
| --- | --- | --- | --- |
| `id` | `Id` | ✅ | Identifiant (`m_…`) |
| `photo` | `Image` | ✅ | L'image |
| `back` | `Image` | | Verso de l'image (second côté d'un contrat, dos d'une photo annoté) ; les personnes s'identifient sur le recto |
| `title` | `string` | | Titre |
| `date` | `Date` | | Date |
| `note` | `string` | | Légende |
| `tags` | `Tag[]` | | Personnes identifiées sur l'image |
| `createdAt` | `number` | | Ajout de l'image, en millisecondes depuis 1970 |

`Tag` : `{ "id": Id, "x": number, "y": number }`, la personne `id` repérée à `x` et `y` pour
cent de la largeur et de la hauteur de l'image ; sans `x` ni `y`, la personne est sur l'image
sans repère sur son visage (encore).

```json
{
  "id": "m_ex_01",
  "photo": "photos/galerie-3f9c2a1e-….jpg",
  "title": "Noces d'or", "date": "1981", "note": "",
  "tags": [{ "id": "p_ex_07", "x": 42.5, "y": 30 }, { "id": "p_ex_08" }]
}
```

Une image apparaît dans la galerie de l'arbre, et sur la fiche de chaque personne identifiée.
Ajoutée, depuis une fiche comme depuis la galerie de l'arbre, elle n'identifie personne d'office :
une photo ajoutée depuis la fiche de quelqu'un ne le montre pas toujours, on l'y identifie dans la
visionneuse. Retirée du formulaire d'une fiche, elle ne montre plus la personne mais reste
dans la galerie ; supprimer une personne la retire des images, qui restent. Les fichiers des
images de la galerie s'appellent `galerie-<uuid>`.

On identifie quelqu'un en ouvrant la photo, en cliquant sur son visage puis en choisissant la
personne ; les personnes nommées dans la légende (titre et note : prénom et nom proches,
`peopleNamedIn`) sont proposées en premier, et chaque vignette porte le nombre de personnes
identifiées.

La galerie n'est pas exportée en GEDCOM ; la sauvegarde `.json` la conserve.

## Types communs

### Image

Une image est l'un ou l'autre :

- une **data URL** intégrée : `data:image/jpeg;base64,…` (sauvegarde `.json`, mode navigateur) ;
- une **référence** `photos/<dossier>/<fichier>` (`.jpg`, `.png`, `.webp` ou `.gif`), avec le serveur
  local ou dans un dépôt GitHub : le fichier est dans `data/arbres/<id de l'arbre>/photos/<dossier>/`
  (voir [Stockage](storage.md#où-sont-les-données)). Le dossier est celui de la personne
  (`DUPONT_Jean`, `DUPONT_Jean_1850` s'il y a un homonyme dans l'arbre) pour son portrait et ses
  actes, `galerie` pour le reste (`model/photo-folders.js`). Une référence `photos/<fichier>`, sans
  dossier, vient d'une version précédente : elle est rangée à l'ouverture de l'arbre ou au prochain envoi.

**Portrait** (`photo` d'une personne) : il est choisi dans le formulaire puis recadré (`ui/crop.js`) : la photo glisse et se zoome
derrière un cadre portrait 4:5, et seule la partie cadrée est gardée, en 256 × 320 pixels (quelques
dizaines de Ko). Il est affiché en haut de la fiche, cadrée vers le haut (le visage) quand une
photo plus ancienne n'a pas ces proportions. Sans photo, la fiche montre
`images/avatar_femme.jpeg` ou `images/avatar_homme.jpeg` selon le sexe
(`images/avatar_neutre.jpeg` s'il n'est pas précisé).

Les images ne sont pas exportées en GEDCOM ; la sauvegarde `.json` les intègre en data URL.

### Date

Les dates sont saisies librement : `12/03/1932`, `03/1932`, `1932`, `12 mars 1932`, `Mars 1932`,
`vers 1850`, `avant 1901`, `après 1790`. Le mois en toutes lettres se lit en français ou en anglais,
sans tenir compte de la casse ni des accents. Elles restent enregistrées telles que saisies et
s'affichent au format `04 Août 1961`. Ce qui n'est pas reconnu (`Javier 1950`, `19/29 Octobre 1861`)
reste du texte libre, affiché tel quel et ignoré par les calculs. L'export GEDCOM les convertit
(`12 MAR 1932`, `ABT 1850`…).

Les dates du calendrier républicain (1792-1805) se lisent aussi (`js/utils/republican.js`) :
`12 vendémiaire an III`, `3 frimaire an 2`, `1er jour complémentaire de l'an IV`, `brumaire an VIII`,
`an XIV`, avec ou sans accents ni majuscules, l'année en chiffres romains, en chiffres ou en lettres
(`an trois`), le mois abrégé (`vend.`, `germ.`), les jours complémentaires (sansculottides, ou
`jour de la vertu`… `jour de la révolution`), et les mêmes préfixes (`vers`, `avant`, `après`).
Elles restent enregistrées telles que saisies et s'affichent suivies de leur équivalent grégorien,
dans la langue de l'interface : `12 vendémiaire an III (3 octobre 1794)`, `germinal an V (du 21 mars
au 19 avril 1797)`. Tous les calculs (tri, âges, cohérence, frise, statistiques, INSEE…) utilisent
cet équivalent ; un mois ou une année couvre tous ses jours grégoriens. La conversion suit la table
des 1er vendémiaire des ans I à XIV (ans III, VII et XI sextiles : six jours complémentaires) et
s'arrête au 10 nivôse an XIV (31 décembre 1805) ; au-delà, ou un jour qui n'existe pas
(`31 brumaire an II`), la date est signalée comme impossible. Un équivalent recopié entre
parenthèses après la date est ignoré, et retiré à l'enregistrement. En GEDCOM, elles passent par
l'échappement de calendrier `@#DFRENCH R@` (`@#DFRENCH R@ 12 VEND 3`, `ABT @#DFRENCH R@ BRUM 8`,
mois `VEND` … `FRUC`, `COMP` pour les jours complémentaires), à l'export comme à l'import.

### Lieu

Les lieux (`birthPlace`, `deathPlace`, lieu d'un événement ou d'une union) restent un texte, au
format « Lieu-dit, Ville (Département), Pays » : `Roussely, Orgnac-sur-Vézère (19)`,
`Bruxelles, Belgique`. Le pays n'est écrit que hors de France : un lieu sans pays est en France,
et le champ Pays affiche « France » par défaut. Un pays connu (`model/countries.js`, en français ou
en anglais) est enregistré en français ; à l'étranger, le département n'est ni déduit ni contrôlé,
et la carte cherche un lieu sans pays en France. La carte ne place que des communes : les lieux-dits
y sont réunis à leur commune (« Bourg, Masseret (19) » -> « Masseret (19) »). Elle s'explore
(`ui/places.js`) : zoom par les boutons ou la molette, déplacement en la faisant glisser, recadrage
sur un département ; un clic sur une commune liste ses personnes et met ses migrations en évidence.
Le formulaire les saisit en quatre champs
(ville, pays, lieu-dit, département) et recompose ce texte (`model/places.js`) ;
sous le département, le nom suit le numéro saisi (« 19 » : Corrèze, `model/departments.js`).
La ville prime : quand elle n'existe que dans un département, celui-ci est rempli ou corrigé en
quittant le champ ; la cohérence et la vue Lieux signalent un département contraire à la ville, et
la vue Lieux propose le lieu corrigé. La liste des communes (actuelles, déléguées et associées, avec
leur département) est `js/data/communes.js`, chargée après l'ouverture et sans rien envoyer en ligne.
Elle se régénère depuis le Code officiel géographique de l'INSEE (licence ouverte) :
`node scripts/build-communes.mjs v_commune_<année>.csv v_mvt_commune_<année>.csv`. Le second
fichier (événements depuis 1943) produit aussi `js/data/commune-changes.js` : chaque ancienne commune
(fusionnée, devenue déléguée, renommée) et la commune qui garde ses registres aujourd'hui ;
le GEDCOM, la carte et la recherche le lisent tel quel.
