# Navigation et lecture à voix haute

[← Documentation technique](../DEVELOPMENT.md)

## Espaces

La navigation propose l'**Arbre**, le **Registre**, puis les thèmes de l'analyse (`AN_GROUPS`
dans `model/analysis-groups.js`) : **Vérifier**, **Documents**, **Temps & lieux** et **Galerie**
(`SPACES` dans `ui/header.js`). Chaque thème rouvre la dernière vue vue chez lui, sinon la
première ; la colonne de l'Analyse ne liste alors que ses vues. Sur un ordinateur, la navigation
forme une colonne à gauche ; sur un téléphone (900 px de large au plus), une barre en bas de
l'écran avec Arbre, Registre, Documents, Temps & lieux et **Analyse**, qui liste toutes les vues
(`css/components/nav.css`). Le nombre de points à vérifier s'affiche sur Vérifier (sur Analyse
au téléphone).

L'espace courant se déduit de l'état (`space()` dans `state.js`) : `S.tab` (`record`, `register`
ou `analysis`) et, dans l'analyse, le thème de `S.analysis`. `setSpace()` (`actions/view.js`) passe
de l'un à l'autre ; il accepte aussi une vue par son nom (`acts`, `sources`, `gallery`, `map`).
`goSpace()` y ajoute un retour à la fiche normale quand elle était en grand. Les classes de
`#main` suivent l'espace (`renderSpaces()`) :

| Classe | Effet |
| --- | --- |
| `wide` | Le panneau prend la place de l'arbre : Registre, Analyse, fiche en grand |
| `side-off` | Panneau replié |
| `sheet` | Téléphone : la fiche ouverte par-dessus l'arbre |

Sur un téléphone, changer d'espace ajoute une entrée à l'historique : le bouton Retour revient à
l'arbre.

## Panneau de côté

- Son en-tête donne le titre, 🔊 pour écouter la fiche, « Fiche en grand » (`S.recordWide` : la
  fiche sur toute la largeur, en colonnes) et le bouton pour replier le panneau.
- La poignée à sa gauche règle sa largeur, à la souris ou avec les flèches du clavier ; un
  double-clic rend la largeur par défaut. La largeur est gardée avec les préférences d'affichage :
  `sideW` pour la fiche, `wideW` pour le panneau large (0 : la largeur par défaut).
- Le panneau replié, un bouton (`#peek`) rappelle la personne au centre et rouvre sa fiche.
- La fiche commence par un bandeau (`.rec-band`) : portrait, nom complet avec le nom de jeune
  fille, années, date et lieu de naissance et de décès (avec le lien Archives), âge.
- Viennent ensuite des liens vers ses parties (identité, vie, famille, sources, notes,
  recherches, galerie) ; la galerie est la dernière.
- **À vérifier** (`toCheckOf()` dans `model/sources.js`) : un encadré sous le bandeau reprend les
  lignes des notes de la fiche qui parlent d'un acte ou d'un écart (« Acte de baptême (…) : … »,
  « …, et non … », « au lieu de »…) et les lignes « À noter : » des notes de ses documents. Une
  remarque recopiée dans les notes n'apparaît qu'une fois, avec un lien vers la lecture de l'acte.
- **Sa vie** (`lifeOf()` dans `model/timeline.js`) : une frise verticale et compacte, naissance,
  unions, naissances des enfants, événements et décès, avec l'âge de la personne ; un nom mène à la
  fiche du proche, « Frise complète » ouvre la vue Frise de l'analyse.
- **Sources** : les actes avec image en vignettes, dans l'ordre de la vie ; une vignette ouvre la
  fenêtre de lecture (image, texte lu, texte en français moderne), et deux pastilles disent ce qui
  existe déjà (texte lu, texte moderne). La liste des sources suit, sans les images.

## Barre d'outils

Les filtres (Lignée directe, Photos, Vivants, N° d'acte) sont rangés dans le menu « Filtres », qui
montre combien sont actifs. Thème, taille du texte, langue, import et export sont dans le menu ⚙.
Quand la place manque, `fitToolbar()` raccourcit d'abord les libellés, puis ne garde que les icônes.
La légende de l'arbre est repliée sous la toile.

## Clavier et commandes

| Touche | Effet |
| --- | --- |
| `1` à `6` | Ouvre l'espace correspondant, dans l'ordre de la navigation |
| `?` | Liste des commandes |
| `/` | Recherche |
| `L` | Écoute la fiche de la personne au centre, ou arrête la lecture |
| Échap | Arrête la lecture, puis ferme la fenêtre ouverte |

Dans la recherche, les commandes (espaces, vues de l'analyse, actions) apparaissent avec les
personnes dès deux lettres ; un texte commençant par `>` ne cherche que les commandes
(`ui/search.js`, `commandList()` dans `events.js`).

## Lecture à voix haute

Le bouton 🔊 de la fiche, « Écouter » sous une source et dans une traduction lisent le texte à
voix haute (`ui/listen.js`) : pour la fiche, le nom, le récit de la vie et les notes.
`services/read-aloud.js` choisit la voix :

1. Avec le serveur local et **Piper** installé : une voix naturelle fabriquée sur l'ordinateur
   (`POST /api/voice/speak`, voir [Commandes à la voix](voice.md#lecture-à-voix-haute-avec-une-voix-naturelle)).
   Le premier morceau est une phrase, pour commencer vite ; le suivant se prépare pendant la lecture.
2. Sinon, une voix installée sur l'appareil (Web Speech API), jamais une voix en ligne : le texte
   part en morceaux de 220 caractères au plus, que certains navigateurs couperaient sinon.

Les symboles sont remplacés avant la lecture (`speakable()`) : « n° » devient « numéro », les
« (?) » et les signes ° † ⚭ × disparaissent.
