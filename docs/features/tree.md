# Arbre et roue d'ascendance

[← Documentation technique](../DEVELOPMENT.md)

## Affichage

- `tree/layout.js` place les ascendants au-dessus de la personne centrale
  (numérotation Sosa : père = 2n, mère = 2n + 1) et les descendants en dessous,
  avec tous les conjoints de chaque personne : le premier à droite, le second à gauche, les
  suivants à droite du premier, reliés par un arc.
- Les boutons Ascendants et Descendants (`ui/header.js`) montrent quatre valeurs à la fois, encadrées
  de « … » : jusqu'au plus lointain ancêtre de la personne centrale pour les ascendants (au moins 2,
  pour ajouter parents et grands-parents), jusqu'à son dernier descendant pour les descendants (au
  moins 1, pour ajouter un enfant). Le choix est gardé d'une personne à l'autre.
- Les autres conjoints d'un ancêtre (par exemple le second compagnon d'une grand-mère
  devenue veuve) s'affichent à côté de lui, sans numéro Sosa : à gauche d'un père,
  à droite d'une mère. On les ajoute depuis la fiche de l'ancêtre, avec
  « Ajouter un conjoint ou une conjointe » ou le champ « Ajouter une union ».
- « Tout l'arbre » (`tree/full-layout.js`) affiche toutes les personnes à plat, une ligne
  par génération : conjoints côte à côte, enfants sous leurs parents, familles sans lien
  posées l'une à côté de l'autre. Les numéros Sosa restent ceux de la personne choisie.
  L'ordre de chaque ligne est cherché pour limiter les traits qui se croisent et leur longueur :
  balayages vers le bas et vers le haut, puis échanges de deux voisins (une fratrie entière ou un
  couple) gardés quand ils améliorent l'ensemble, dans une limite de temps (400 ms) pour les grands
  arbres. Chaque conjoint se place du côté de ses parents, et un couple issu de deux familles se
  pose entre elles. Le calcul est gardé tant que les données ne changent pas : zoomer ou cliquer ne
  le refait pas.
- Les fiches sont en portrait (`CARD_W` × `CARD_H`) : la photo ronde, ou l'avatar, au-dessus du
  prénom, du nom et des dates ; le symbole du sexe et le numéro Sosa dans les coins du haut. Le
  contour est bleu pour un homme et rose pour une femme. L'impression garde des fiches en largeur,
  sans photo (`PRINT_W` × `PRINT_H`). Une fiche n'est réécrite que si son contenu change, pour ne
  pas décoder à nouveau les photos à chaque affichage.
- « Lignée directe » entoure d'un halo vert, en anneau autour du contour, qui garde ainsi sa
  couleur, les ancêtres directs de la personne centrale (ceux qui ont un numéro Sosa) et colore les traits qui remontent jusqu'à eux. À l'impression, seul le
  contour des fiches est vert.
- « Photos » montre chaque fiche en photo ronde (l'avatar quand il n'y en a pas), sans texte : le
  nom et les dates apparaissent au survol ou au clavier, et les lecteurs d'écran lisent toujours
  la fiche entière. Les cartes passent de `CARD_W` × `CARD_H` à `PHOTO_D` (`config.js`) :
  `setCardSize()` change la taille avant chaque mise en page, et l'arbre tient plus de monde à
  l'écran. Le choix est gardé avec les préférences d'affichage (`photos`). L'impression garde
  ses propres fiches (`withPrintCards()`). En éventail, chaque secteur montre une photo ronde, le nom en
  infobulle. « Lignée directe » y est grisé : tout l'éventail est la lignée directe.
- « Vivants » et « N° d'acte » sont des filtres : les fiches qui n'y répondent pas sont estompées
  (`passesFilter` dans `model/people.js`), les autres restent nettes. « Vivants » garde les personnes
  qui ne sont pas décédées ; « N° d'acte » garde celles dont une source du décès porte un numéro
  d'acte, dans sa cote ou dans son titre (« Acte n°412 », comme l'ajoute la vérification INSEE :
  `hasDeathNumber`). Un seul filtre à la fois ; un second clic l'enlève. Le choix est gardé avec
  les préférences d'affichage (`filter`) ; l'éventail estompe aussi ses secteurs, l'impression l'ignore.
- Les espaces Sources, Galerie et Carte s'affichent à la place de l'arbre, sur toute la largeur
  (`renderStageGallery` dans `ui/render.js` pour la galerie) ; l'arbre reste dessiné dessous. L'espace
  Arbre, la touche 1 ou Échap le ramènent (voir [Navigation](navigation.md)).
- Dans l'espace Sources, un acte de naissance s'écrit toujours « Acte n°16 · Ville (11) » : le numéro
  pris dans son titre ou sa cote (`actNumber`), la ville de naissance de l'enfant sans le hameau et
  le numéro du département (`birthTown`, `model/places.js`). La cote suit en petit quand elle dit
  autre chose que le numéro ; sans numéro, « Acte de naissance · Ville (11) ». Rien n'est modifié
  dans les données : seul l'affichage change.
- « Lignée directe », « Photos » et les deux filtres sont dans le menu « Filtres ». Quand la barre
  manque de place, les libellés raccourcissent, puis les boutons passent en icônes (le nom reste
  en infobulle et pour les lecteurs d'écran).
- « Éventail » (`tree/fan.js`) remplace l'arbre par la roue d'ascendance de la personne
  centrale, jusqu'à 10 générations, père à gauche et mère à droite de chaque secteur. Seuls les
  ancêtres connus et une case vide juste au-dessus d'eux sont tracés, et la roue est recadrée sur eux ;
  dans les anneaux les plus serrés, le nom tient sur une ligne (zoom jusqu'à 300 % pour le lire).
  Au survol d'un ancêtre (`ui/fan-hover.js`), une étiquette donne son nom, son numéro Sosa, sa
  génération, sa naissance et son décès, et son chemin jusqu'au centre reste net quand le reste
  s'estompe. Un double-clic centre la roue sur lui ; un double-clic au centre revient en arrière.
  Une barre au-dessus de la roue fait de même (« ← Revenir à… ») et descend vers un descendant de la
  personne centrale, jusqu'au plus lointain connu (liste rangée par génération), même après un
  rechargement ; elle signale une personne sans ancêtre connu.
- « Supprimer » une fiche se trouve sur la fiche de la personne centrale, dans la fenêtre d'une
  personne (clic sur sa carte) et dans le formulaire d'une fiche existante (pour une personne créée
  au mauvais endroit). Une confirmation est demandée ; ses liens sont retirés, « Annuler » rétablit tout.

## Plusieurs arbres

Voir [Stockage des données](../storage.md#plusieurs-arbres).
