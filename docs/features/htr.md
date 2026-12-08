# Lecture des écritures anciennes

Lignée lit le texte manuscrit des documents des sources (actes, contrats, lettres classées aux
archives) : chaque ligne trouvée sur l'image devient une ligne de texte, que l'on corrige ensuite.

- **La lecture se fait sur l'ordinateur**, par le serveur local (`npm start`) : rien n'est envoyé
  sur Internet. Elle prend environ une minute par page.
- **Le texte est gardé dans l'arbre** (champs `text` et `backText` de la source, voir
  [Format des données](../data-format.md)) : il part sur GitHub avec le reste, et s'affiche
  partout, même là où la lecture n'est pas possible (GitHub Pages, autre ordinateur).
- **Il n'est pas parfait.** Les lignes dont le modèle doute sont marquées en orange ; une ligne
  corrigée passe en vert (vérifiée).

## Installer la lecture

La lecture utilise [Kraken](https://kraken.re), logiciel libre de reconnaissance d'écriture, et le
modèle [Manu McFrench V3](https://doi.org/10.5281/zenodo.10874058) (manuscrits français, licence
libre). Une seule fois, dans un terminal (Python 3.10 ou plus récent, environ 2 Go) :

```sh
python3 -m venv ~/lignee-kraken
~/lignee-kraken/bin/pip install kraken
~/lignee-kraken/bin/kraken get 10.5281/zenodo.10874058
```

Si `python3 -m venv` signale que `ensurepip` manque (Debian, Ubuntu), créer l'environnement avec
`python3 -m venv --without-pip ~/lignee-kraken`, puis installer pip avec
`curl -sS https://bootstrap.pypa.io/get-pip.py | ~/lignee-kraken/bin/python`.

Puis relancer `npm start` : les liens « Lire le texte » apparaissent. Ailleurs :

- `LIGNEE_KRAKEN` : chemin du programme `kraken` (par défaut `~/lignee-kraken/bin/kraken`) ;
- `LIGNEE_HTR_MODEL` : chemin du modèle (par défaut `ManuMcFrenchV3.mlmodel`, cherché là où
  `kraken get` range les modèles, `~/.local/share/htrmopo/`).

Sans Kraken ou sans modèle, Lignée fonctionne comme avant et ne propose pas la lecture.

## Utilisation

- Sur une fiche ou dans l'espace Sources, « Lire le texte » ouvre le document :
  l'image à gauche, le texte à droite. Recto et verso se lisent séparément.
- Survoler une ligne de texte l'éclaire sur l'image. On la corrige directement ; Entrée garde la
  correction et passe à la ligne suivante, les flèches montent et descendent. Ctrl+Z annule.
- « Relire le document » relance la lecture : le texte et les corrections sont remplacés.
- « Lire le texte de N documents », en haut de la vue Sources, lit l'un après l'autre tous ceux
  qui ne l'ont pas encore été ; « Arrêter » s'arrête après le document en cours.
- La recherche de la vue Sources cherche aussi dans le texte lu.
- « Recadrer », en haut de la fenêtre, recadre la face affichée (le même cadre libre que dans la
  galerie) : l'image recadrée remplace l'ancienne, et les lignes déjà lues gardent leur place sur
  elle (leurs cadres suivent, coupés au nouveau bord ; une ligne restée hors du cadre disparaît).
  Ctrl+Z annule.
- Un texte lu sur une image remplacée depuis par un autre moyen (changée sur la fiche) ne compte plus.

## Remplir les fiches d'après l'acte

Une fois l'acte lu (ou traduit), le bouton **« Remplir les fiches »**, sous le texte, demande au
modèle de langue de l'ordinateur (Qwen par Ollama, celui des [commandes à la voix](voice.md)) qui
l'acte nomme. Le bouton n'apparaît qu'avec le serveur local et Ollama installé ; la lecture prend
une à quelques minutes sur un ordinateur sans carte graphique.

- **Ce que le modèle cherche** : la nature de l'acte (naissance, baptême, mariage, décès,
  sépulture), sa date et son lieu, et chaque personne citée avec son rôle (l'enfant ou le défunt,
  le père, la mère, le conjoint, les époux et leurs parents, les témoins, le parrain, la marraine),
  ses prénoms, son nom, son sexe, son âge, sa profession, son domicile, et « feu » (décédé).
- **Écritures anciennes** : la consigne prévient le modèle des fautes de lecture, du vieux français
  (« led. », « feu », « icelle ») et du latin des registres paroissiaux. Une date du calendrier
  républicain (« 3 floréal an XII ») est gardée telle qu'elle est écrite.
- **Âges** : « âgé de quarante ans » dans un acte de 1835 donne une naissance « vers 1795 » (une
  date républicaine compte pour l'année où tombe la plus grande partie de l'an : an XII → 1804).
- **Une proposition par personne**, avec ce que l'acte en dit et ses liens (« Enfant de Pierre
  Lacoste et de Jeanne Maury », « Mariage avec… »). Elle va à une fiche existante quand le nom est
  celui d'une personne de l'arbre (même prénom, nom qui se prononce pareil : « Mauri » pour
  « Maury ») : les personnes qui citent déjà le document, la personne au centre et leurs proches
  sont proposées d'office ; un homonyme plus lointain reste au choix, dans la liste « Fiche ».
- **Rien n'est enregistré sans un clic.** « Accepter » enregistre la proposition par le chemin
  habituel du formulaire, en une action que Ctrl+Z annule ; « Rejeter » la retire de la liste ;
  « Accepter les N propositions » les enregistre toutes en une action.
- **Une fiche existante garde ses valeurs** : seuls les champs vides se remplissent ; ce que l'acte
  dit autrement (une autre profession, une autre date) s'ajoute à ses notes, « D'après l'acte
  du… ».
- **Les liens suivent les propositions acceptées** : l'enfant reçoit son père et sa mère, les
  parents leur union, les époux leur mariage avec la date et le lieu de l'acte. Chaque personne
  cite le document (naissance pour l'enfant, décès pour le défunt, l'union pour les époux), avec
  son rôle (père, mère, conjoint, témoin).

| Fichier | Rôle |
| --- | --- |
| `js/model/act-fill.js` | La consigne et le schéma JSON du modèle, l'acte nettoyé (`cleanAct`), les âges et les années, les propositions et les homonymes |
| `js/services/act-fill.js` | Le modèle est-il là (`GET /api/voice`) ; envoi du texte au serveur |
| `js/ui/act-fill.js` | Les propositions dans la fenêtre du document, les personnes proches du document |
| `js/actions/act-fill.js` | L'enregistrement des propositions acceptées (`savePerson`, une action annulable) |
| `voice.js`, `server.js` | `POST /api/acts/extract` : le texte à Ollama, réponse contrainte par le schéma |

## Fonctionnement

| Fichier | Rôle |
| --- | --- |
| `htr.js` | Côté serveur : lance `kraken segment -bl ocr` sur la photo (une lecture à la fois), lit le fichier ALTO produit (`parseAlto`) |
| `server.js` | `GET /api/htr` (lecture possible ?), `POST /api/trees/<arbre>/photos/<fichier>/read` |
| `js/services/htr.js` | Côté page : demande au serveur s'il peut lire, et lit une photo |
| `js/ui/reading.js` | La fenêtre du document, les corrections, la lecture de tous les documents |

Chaque ligne garde son cadre sur l'image (`box`, en fractions de la largeur et de la hauteur),
la confiance la plus basse du modèle sur la ligne (`conf`), et `ok` une fois corrigée.
