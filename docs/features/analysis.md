# Espace Analyse

[← Documentation technique](../DEVELOPMENT.md)

Les vues sont rangées en thèmes (`AN_GROUPS` dans `model/analysis-groups.js`) : **Vérifier**
(Parenté, Cohérence, Doublons, Statistiques), **Documents** (Actes, Recherches à faire, INSEE,
Sources, Archives), **Temps & lieux** (Éphémérides, Frise, Lieux, Carte) et **Galerie**. Chaque
thème est un espace de la navigation ; sur un ordinateur, la colonne de gauche de l'Analyse ne liste
que les vues du thème ouvert, sur un téléphone toutes (voir [Navigation](navigation.md)).

Chaque vue garde une seule ligne en vue en haut ; ses explications sont derrière une note ⓘ, qui
s'ouvre au survol ou au focus (`noteLine` et `infoTip` dans `ui/analysis.js`). Les filtres sont des
boutons à bascule avec leur nombre, comme ceux de l'arbre (`.filter-panel`, `.flt-row`). Le
Registre, les Lieux, les Actes et les Sources ont une rangée de lettres A à Z (`letterBar` dans
`ui/letters.js`) : une lettre ne garde que les noms qui commencent par elle, les lettres sans nom
sont grisées, la même lettre de nouveau montre tout. Partout, survoler le nom d'une personne
affiche sa carte (portrait, naissance, décès, parents, unions, enfants : `ui/person-peek.js`), et
une flèche en bas à droite remonte en haut des longues listes (`ui/to-top.js`).

- **Parenté** : le lien entre deux personnes, par le sang ou par alliance, l'ancêtre commun le
  plus proche et le chemin, surligné dans « Tout l'arbre ». Depuis une fiche : « Lien de parenté avec… ».
  Les deux personnes sont deux cartes (portrait, années, recherche comme dans l'en-tête), avec un
  bouton ⇄ qui les échange ; le lien s'écrit en grand, puis le chemin se dessine personne par
  personne, l'ancêtre commun dans la couleur du thème.
- **Cohérence** : trois niveaux de gravité (limites dans `model/checks.js`, ordre `SEVERITIES`) :
  **erreurs** (impossible), **à vérifier** (très improbable) et **pour information** (faute de
  profession probable, parent non rattaché, marié sans conjoint, décès manquant, nom de naissance
  différent de celui du père). En haut, un compteur par niveau (signe ✕ / ! / i, nombre, libellé)
  mène à sa liste ; les erreurs d'abord. Chaque ligne porte un badge (signe et mot, jamais la couleur
  seule), le message aux noms cliquables, puis ses actions : « Corriger » quand la correction est
  connue (profession : d'un clic, annulable ; département d'un lieu : « Corriger dans Lieux »),
  sinon « Modifier » ouvre le formulaire de la fiche (en écriture seulement) ; « Ouvrir » affiche la
  fiche ; « Ignorer » masque le point (gardé dans ce navigateur), et « Tout réafficher » les ramène.
  Sur téléphone, le badge, le message et les actions s'empilent. Leur nombre s'affiche sur le
  bouton Vérifier de la navigation.
  Les dates imprécises ne sont signalées que si l'incohérence est certaine ; « vers » compte pour
  cinq ans de marge, et le texte libre n'est pas contrôlé.
  Les liens sont aussi vérifiés : sexe du père et de la mère, grand-parent et petit-enfant à moins
  de 34 ans d'écart, parent connu par une union mais non rattaché, marié sans conjoint, personne sans
  décès de plus de 110 ans (d'après sa naissance ou celle de son premier enfant), nom de naissance
  qui n'est ni celui du père, ni le double nom du père et de la mère (dans un sens ou dans l'autre,
  espaces et tirets indifférents).
  Les dates écrites autrement que les autres (« 4 juilet 1961 », « 4/7/1961 ») et les prénoms ou
  noms sans leurs majuscules (« marie-lou », « Roux ») sont comptés, et « Mettre en forme » les
  corrige tous d'un coup (annulable) : une majuscule à chaque prénom, le nom de famille et le nom de
  jeune fille tout en majuscules (« ROUX »), jour et mois sur deux
  chiffres, mois en toutes lettres bien orthographié avec ses accents (« 4/7/1961 » devient
  « 04 Juillet 1961 », « avant 3 aout 1914 » devient « Avant 03 Août 1914 »). Chaque
  fiche enregistrée est déjà écrite ainsi. Une date du calendrier républicain (« 12 vendémiaire
  an III ») garde l'écriture de l'acte : seul le préfixe prend sa majuscule et un équivalent
  grégorien recopié entre parenthèses est retiré. Elle est contrôlée sur son équivalent grégorien ;
  un jour qui n'existe pas (« 31 brumaire an II », « 11 nivôse an XIV ») est une date impossible.

- **Doublons** : fiches au même prénom usuel et au même nom, sans date contradictoire. Chaque paire
  est une carte : les raisons du rapprochement en pastilles, le décompte des champs identiques et
  différents, puis les deux fiches côte à côte (portrait, nom, années), champ par champ (prénoms,
  nom, nom de naissance, sexe, naissance et décès avec leurs lieux, profession, père, mère,
  conjoints ; `sideBySide` dans `model/duplicates.js`). Chaque champ porte un signe et son mot :
  = identique, ≠ différent (ligne surlignée), + d'un seul côté ; les champs vides des deux côtés
  sont omis. Sur téléphone, le nom du champ passe au-dessus des deux valeurs.
  « Fusionner, garder la fiche 1 / 2 » : la fiche gardée conserve ses champs remplis, l'autre
  complète les vides ; la fusion
  reporte enfants, unions et identifications sur la fiche gardée ; elle s'annule. « Ce n'est pas
  un doublon » est gardé dans ce navigateur, pour chaque arbre (clé `lignee.dups.v1`) : la paire
  n'est plus proposée, même après rechargement.
- **INSEE** (avec `npm start` seulement : matchID n'autorise pas les appels venant d'une page web
  (pas d'en-têtes CORS), le site GitHub Pages ne peut donc pas l'interroger) : rapproche les fiches du fichier des décès de l'INSEE
  (décès survenus en France depuis 1970), que publie matchID. « Vérifier » interroge, une fiche par
  seconde, les fiches nouvelles ou dont le nom, le prénom, le sexe ou la naissance a changé ; les
  autres gardent leur résultat (clé `lignee.insee.v1` de ce navigateur, par arbre). Ne partent que le
  nom de naissance, le premier prénom, le sexe et la date de naissance ; ni les personnes mortes avant
  1970 ou nées avant 1870, ni les vivants de moins de 75 ans. L'acte retenu est « certain » (même
  date de naissance exacte, sans homonyme), « probable » ou une simple piste (`model/insee.js`) ;
  « C'est bien lui / elle » confirme une piste, qui se reporte alors comme un acte sûr (la
  confirmation vaut pour cet acte-là).
  En haut, la connexion à matchID, « Vérifier N fiches » (une barre suit la vérification) et un
  compteur par groupe : écarts, à compléter, pistes, conformes. Chaque fiche est une carte : portrait,
  degré de certitude, un tableau des écarts (valeur de la fiche barrée, valeur de l'INSEE,
  « Reporter » en bout de ligne), puis l'acte de l'INSEE en encart.
  La vue liste les écarts (date ou lieu de naissance ou de décès, personne marquée vivante), ce qui
  complète la fiche, les prénoms de l'état civil, le nom de naissance et le numéro de l'acte de
  décès ; « Reporter » écrit une valeur dans la fiche, en une action annulable. Les dates s'écrivent
  « 08 Août 1927 » ; le numéro d'acte devient une source « Acte de décès », fait « Décès »,
  intitulée « Acte n°163 » et placée au lieu du décès. L'INSEE écrit les noms sans accents : les
  prénoms déjà dans la fiche gardent leur orthographe, les autres reprennent leurs accents d'après
  l'arbre puis d'après une liste de prénoms français (`model/first-names.js`) ; le nom de naissance,
  d'après les noms de l'arbre, va dans le nom de jeune fille d'une femme.
  Sans compte, matchID n'accepte que quelques recherches puis répond « connexion nécessaire » :
  la vue propose alors l'inscription gratuite (adresse e-mail, puis code reçu par e-mail). Le jeton
  est gardé par server.js dans `data/matchid.json` (ignoré par git, jamais servi aux pages) et
  renouvelé la veille de son expiration ; les fiches déjà vérifiées restent acquises.
  Routes du serveur local qui relaient ces appels : [Relais vers le fichier des décès](../insee.md).
- **Actes** : les actes à demander, de décès (avec `npm start` seulement, comme la vue INSEE), de
  naissance ou de mariage (au choix en haut de la vue, d'après les fiches). Des filtres en boutons
  (provenance, suivi de la demande), une recherche par nom ou prénom et les lettres A à Z réduisent
  la liste. Chaque mairie est une carte : son nom, le nombre d'actes, son état (« Demandé », ou
  « Sans réponse · N sem. » quand une relance aiderait), une ligne par acte (la personne, ce qu'il
  faut demander, la date de la demande, « + Ajouter aux recherches »), la mairie trouvée en encart
  avec son e-mail, puis « Copier la liste », « Trouver la mairie » et « Déjà demandé » ou « Relancer ».
  Les actes de naissance s'écrivent « Acte n°16 · Ville (11) ».
  Pour les décès : les actes de décès à demander aux
  mairies. Reprend les fiches vérifiées par l'INSEE (acte certain, probable ou confirmé) qui ont un
  numéro d'acte, et les décès d'avant 1970 que l'INSEE ne connaît pas, d'après les fiches (date sûre,
  commune en France ; sans numéro : la mairie retrouve l'acte avec le nom, la date et le lieu,
  `recordDeathAct`), regroupés par mairie à contacter aujourd'hui : un décès dans une commune qui a
  fusionné depuis (commune nouvelle, commune déléguée, changement de nom) est rangé sous la commune
  d'aujourd'hui, qui garde ses registres, et la ligne rappelle la commune du décès
  (`js/data/commune-changes.js`, chargé à l'ouverture de la vue). Mairies rangées par département,
  l'étranger puis les communes inconnues à la fin. « Copier la liste » (une mairie) et « Copier toute
  la liste » mettent dans le presse-papiers « Mairie de … » puis une ligne par acte (nom et prénoms de
  l'état civil, naissance, décès, numéro) ; « Exporter en CSV » télécharge tous les actes pour un
  tableur. Le fichier de l'INSEE ne donne que le numéro de l'acte de décès, pas celui de l'acte de
  naissance (`deathActsByCommune` dans `model/insee.js`).
  « Trouver la mairie » cherche la mairie dans l'annuaire officiel de service-public.fr (données
  ouvertes ; seuls le nom de la commune et son département partent, `services/town-hall.js`) et
  affiche son adresse e-mail, son téléphone et son formulaire de contact, avec « Écrire un e-mail
  prérempli » : un lien `mailto:` qui ouvre la messagerie avec l'objet et la demande, liste des actes
  comprise. Le champ « Votre adresse e-mail » (gardé dans ce navigateur, clé `lignee.cc.v1`) la met
  en copie, pour garder une trace de chaque demande. Rien n'est envoyé sans que l'utilisateur relise
  et envoie lui-même. Une mairie
  introuvable (Paris, par exemple, nommée autrement) renvoie vers la recherche de l'annuaire.
  « Préparer toutes les demandes » fait la même recherche pour toutes les mairies d'un clic (l'une
  après l'autre, une pause de 300 ms entre deux), puis affiche « Demandes prêtes » : un lien
  « Écrire à la mairie de … » par mairie qui a une adresse e-mail, et la liste de celles à contacter
  à la main, chacune avec le lien de son formulaire de contact (ou de son site, ou de la recherche de
  l'annuaire). Les grandes villes (Bordeaux, Limoges, Albi…) ne publient pas d'adresse e-mail dans
  l'annuaire et passent par leur formulaire ; Paris a une mairie par arrondissement, que le fichier de
  l'INSEE tel que Lignée le garde ne précise pas. Un navigateur n'ouvre qu'un e-mail par clic : on les
  envoie l'un après l'autre.
  Une fiche qui a déjà la photo de son acte (source de décès ou d'inhumation, ou qui appuie le décès,
  avec son image : `hasDeathDocument`) n'est plus proposée : l'acte a déjà été obtenu ; la vue dit
  combien de fiches sont dans ce cas.
  Les décès d'avant 1800 (`ARCHIVES_BEFORE`) ne vont pas aux mairies mais aux archives
  départementales, qui conservent les registres paroissiaux et les premiers registres d'état civil :
  un groupe « Archives départementales : Haute-Vienne (87) » par département (commune
  d'aujourd'hui, comme pour les mairies), rangé avant les mairies du département, chaque ligne
  rappelant la commune du décès. « Trouver les archives » cherche dans le même annuaire le service
  « Archives départementales - … » du département (les Archives de Paris pour Paris ; seul le numéro
  du département part, `findArchives`), et l'e-mail prérempli demande les actes de décès ou de
  sépulture, avec la cote du registre en ligne s'il est numérisé. Sans département connu ou à
  l'étranger, le décès reste rangé par commune.
  Chaque ligne propose « + Ajouter aux recherches » : la fiche reçoit la recherche « Demander l'acte
  de décès » (de naissance, de mariage), de la catégorie de l'acte, avec la mairie ou les archives
  pour lieu (`actTask`). Le lien disparaît quand la fiche a déjà cette recherche à faire. En haut de la
  vue, « N recherches à faire dans les fiches » mène à la vue Recherches à faire.
- **Recherches à faire** : la liste de recherches de toutes les fiches (voir plus bas), à la manière
  des tâches de Heredis. Elle complète les actes à demander sans les reprendre : les actes sont
  calculés d'après les fiches, les recherches sont écrites à la main (« trouver le mariage vers 1850
  à Tulle », « demander l'acte de décès à la mairie de Brive »). Regroupées par personne ou par lieu
  (les recherches sans lieu à la fin), filtrées par catégorie (le menu n'apparaît qu'avec deux
  catégories ou plus) et par état : à faire (par défaut), faites, toutes. Chaque ligne dit sa
  catégorie, son lieu et sa date d'ajout ou de fin ; le nom ouvre la fiche en fenêtre, « Ouvrir la
  fiche » la met au centre de l'arbre, où la recherche se coche, se modifie ou se supprime.
  `treeTasks`, `groupTasks` et `countByKind` dans `model/tasks.js`. Dans la recherche de
  l'en-tête, la commande « Analyse › Recherches à faire » y mène.
- **Statistiques** : un tableau de bord. Les grands chiffres en tuiles compactes (personnes,
  hommes et femmes, unions, générations, longévité moyenne et vie la plus longue, ascendants
  trouvés), puis des graphiques en HTML et CSS, calculés dans `model/stats.js` :
  - la pyramide des âges au décès (`agePyramid`), par tranche de dix ans, les hommes à gauche,
    les femmes à droite, sur une seule échelle ; les personnes de sexe non précisé sont comptées
    à part ;
  - la longévité par génération de « Tout l'arbre » (`lifeByGeneration`) : une barre fine pour
    l'âge moyen au décès, un point pour les hommes et un pour les femmes ;
  - les naissances par décennie (par quart de siècle au-delà de 250 ans : `births`), en colonnes
    sur un axe gradué (`niceTicks`) ;
  - les prénoms les plus fréquents par siècle de naissance (`namesByCentury`), le premier prénom
    seulement, hommes et femmes côte à côte ;
  - les noms de naissance et les lieux les plus cités, et les ascendants trouvés génération par
    génération.

  Chaque graphique a sa légende dès qu'il a deux séries (les textes restent dans les couleurs du
  texte, les couleurs des hommes et des femmes sont celles des cartes), le détail d'une barre ou
  d'une ligne au survol, au toucher ou au focus (`data-tip`), et ses chiffres dans un tableau
  dépliable « Voir en tableau » (accessibilité). Le tableau des générations reprend aussi le nombre
  de personnes et d'enfants par parent.
- **Éphémérides** (dates exactes seulement ; un 29 février se fête le 28 les années non
  bissextiles) : aujourd'hui en feuille de calendrier, les personnes du jour en cartes avec leur
  portrait, puis les 7 prochains jours ; le mois, entre ses flèches, compte ses naissances, unions et
  décès, puis montre une feuille par jour. Une couleur par sorte de date, et un badge pour les
  anniversaires ronds (10, 20… 100 ans).
- **Frise** : le fil d'une vie, une ligne au milieu avec les décennies en jalons. Chaque événement
  est une carte avec son portrait, d'un côté puis de l'autre ; les repères historiques (plutôt
  français, `model/history-data.js`) sont des pastilles sur la ligne, avec l'âge qu'avait la
  personne. Pour la personne seule, la frise ajoute ce qui est arrivé à ses proches pendant sa vie
  (naissances des frères et sœurs, enfants et petits-enfants, décès des parents, grands-parents,
  conjoints, frères et sœurs, enfants : `closeOnes` dans `model/timeline.js`) ; pour la famille
  proche, parents, frères et sœurs, conjoints et enfants ont leurs propres événements. Une vie qui
  continue finit sur « Aujourd'hui », avec l'âge atteint. Sur un écran étroit, la ligne passe à
  gauche.
- **Lieux** : les lieux cités, groupés par département (`placeGroups` dans `model/places.js`) : un
  en-tête par département, son nom et son numéro, ses communes, ses personnes et ses mentions, et le
  nombre de lieux à vérifier ; à l'étranger un groupe par pays, les lieux sans département dans un
  groupe à part. Chaque groupe se replie (bouton de l'en-tête, « Tout déplier » / « Tout replier ») :
  ouverts quand il y en a trois au plus ou qu'une initiale est choisie, repliés sinon ; le choix est
  gardé tant que l'application reste ouverte. Dans un groupe, chaque commune a ses personnes et ses
  mentions, puis ses lieux (lieux-dits compris) en petites tuiles côte à côte. La rangée A à Z garde
  les seuls lieux des villes de cette initiale. On corrige la ville, le lieu-dit ou le
  département, puis « Renommer partout » : naissances, décès, événements et unions suivent, en une
  seule action annulable. Donner le nom d'un lieu existant réunit les deux. Un département qui
  contredit la ville est signalé dans la tuile, et déjà corrigé dans ses champs.
- **Carte** : les communes citées et les migrations de chaque personne (`personMoves` dans
  `model/places.js`) : de sa commune de naissance à celle de son décès, ou, au choix, de la commune
  de naissance d'un parent à la sienne (le choix n'apparaît que si l'arbre a les deux sortes ; sans
  décès localisé, ce sont celles des parents). Une flèche fine (2 px) par trajet et par période ; au
  survol (ou au toucher, la zone sensible est plus large que le trait), le trajet et les personnes
  qui l'ont fait, avec leurs années. La couleur suit la période de naissance : au plus trois périodes
  de décennies entières (`movePeriods`), trois teintes qui restent distinctes pour les daltoniens,
  avec un pas pour le thème clair et un pour le thème sombre (`light-dark()`), gris pour une date
  inconnue. Une légende (couleur, période, nombre de migrations montrées) est toujours là dès deux
  séries ; la liste des migrations, à côté ou sous la carte, en est le tableau : période, personne
  (lien vers sa fiche), années, trajet, les plus anciennes naissances d'abord. La frise sous la
  carte a deux curseurs par décennie, « à partir de » et « jusqu'à » (`movesBetween`) : seules les
  personnes nées dans cette période sont montrées, points comme flèches, les dates inconnues seulement
  sans borne ; ▶ fait défiler les décennies, « Tout » revient à toute la carte. Les couleurs ne
  changent pas avec la frise. La carte est à la taille de l'écran, les notes et les migrations dans
  une colonne à droite sur un grand écran (`analysisMapSize`) ; elle se redessine quand la fenêtre
  change de taille.
  Le bouton « Localiser » envoie les noms des lieux, et eux seuls, à OpenStreetMap (Nominatim),
  un par seconde. Rien ne part sans ce clic. Les coordonnées sont gardées dans ce navigateur
  (clé `lignee.geo.v1`). Le fond est un contour simplifié de la France, sans fichier externe.
- **Sources** : chaque document de l'arbre, une seule fois, rangé par nature (naissance, mariage…),
  puis par personne citée (nom puis prénom), puis par titre (les numéros dans l'ordre : n°3 avant n°10) ;
  dans chaque nature, un en-tête par famille (« BOURREL - 7 actes ») précède ses actes, les fiches sans nom à la fin ; avec sa vignette et les fiches qui le citent, et pour quel fait (`sourceLibrary`
  dans `ui/analysis.js`). Un acte de mariage cité par les deux époux n'apparaît qu'une fois. Dans
  le formulaire, un document partagé l'indique : le modifier le modifie pour toutes ces fiches.
  Trois filtres : la nature du document (des boutons, avec leur nombre), une recherche dans le titre,
  le lieu, la cote, la note et les noms des personnes qui le citent, et les lettres A à Z du nom de
  ces personnes. Les archives n'y sont pas : elles ont leur vue.
- **Archives** : les sources de nature « Archives familiales » (`ARCHIVE_KIND` dans
  `model/people.js`) : papiers de famille, et images classées depuis la galerie. Même liste que
  Sources, par famille, avec la recherche mais sans choix de nature. Ce sont toujours des sources,
  citées par les fiches ; changer la nature d'une source dans le formulaire la fait passer d'une
  vue à l'autre. Un clic sur une archive l'ouvre dans la visionneuse de la galerie (`openArchive`
  dans `ui/media.js`) : les personnes qui la citent, un rond sur le visage de celles que ses `tags`
  placent, qui s'allume au survol de leur nom. Identifier quelqu'un sur l'archive lui fait la citer ;
  le retirer lui retire sa citation, sauf la dernière personne (sans elle, l'archive disparaîtrait).
  « Remettre dans la galerie » en refait l'image de galerie, avec ses repères, son verso, sa légende et
  sa lecture ; « Supprimer l'archive » la retire des fiches après confirmation ; tout est annulable.
- **Galerie** (`ui/gallery.js`, `model/gallery.js`) : une mosaïque des photos de l'arbre et des
  images de ses actes (sources avec photo, sauf les archives familiales, qui ont leur vue). Deux
  rangées de boutons : « Afficher » (Tout, Photos de famille, Actes, chacun avec son nombre) et
  « Regrouper » (Par époque : par quart de siècle, le plus ancien d'abord, « Sans date » à la fin ;
  Par personne : un groupe par personne, dans l'ordre des noms, son nom ouvrant sa fiche, une image
  montrant plusieurs personnes étant dans chacun de leurs groupes ; les petits groupes se rangent
  côte à côte). Une troisième rangée, « Type d'acte », filtre les actes par type (Naissance,
  Baptême, Mariage, Décès, Sépulture, Autre, ceux de l'arbre seulement, avec leur nombre ; le même
  type à nouveau les montre tous ; choisir un type passe sur « Actes »). Chaque image est une carte :
  l'image carrée (le haut de la page pour un acte), puis la ou les personnes concernées, et l'année
  (et le lieu pour un acte) ou « Photo · 1931 ». Un acte porte sur son image une pastille de son
  type : le signe des généalogistes (° naissance, ≈ baptême, × mariage, † décès, □ sépulture), le mot
  et une couleur propre, reprise par son cadre et par son bouton de filtre (couleurs vérifiées pour
  les daltoniens ; le signe et le mot suffisent sans elles). L'année d'une photo est
  sa date, sinon une année écrite dans son titre ou sa légende ; sans elle, la photo est « Sans
  date », avec en italique « ≥ 1992 » : au plus tôt la naissance de la plus jeune personne
  identifiée (une borne, pas une date : elle ne la range pas dans une époque). L'année d'un acte est
  celle du fait qu'il appuie (naissance, décès, union, événement), sinon celle de son titre ou de son
  texte moderne ; un acte s'ouvre dans la lecture (texte lu et texte moderne). « Ajouter des photos »
  et « Visages à identifier » sont dans le cadre des filtres. Une photo s'ouvre dans la
  visionneuse, dont les flèches suivent les photos dans l'ordre de la mosaïque. Au survol, un aperçu
  trois fois plus grand (`ui/peek.js`). Rangées à part des fiches (voir
  [Galerie](../data-format.md#galerie-media)). « Ajouter des photos » les ajoute à la galerie de
  l'arbre, sans personne identifiée ; la première case de la galerie d'une fiche, sur une fiche, ajoute des photos où la personne
  est identifiée (sans repère, à placer ensuite sur son visage). Une seule image s'ouvre d'abord
  dans le recadrage libre (`ui/crop-free.js` : un cadre à poignées, déplaçable et redimensionnable,
  sans format imposé) ; ensuite, la visionneuse l'affiche pour identifier les personnes. Dans la
  visionneuse, « Recadrer », « Classer aux archives » (l'image devient une source « Archives
  familiales », citée par les personnes identifiées, et passe dans la vue Archives avec ses repères
  et sa lecture) et « Supprimer
  l'image » (après confirmation, annulable) ; recadrer
  garde les personnes identifiées à leur place, et retire celles qui sortent du cadre. Pour choisir
  la personne d'un visage, un champ de recherche (nom, lieu, année) remplace la liste de tout l'arbre ;
  Entrée prend le premier résultat. Sans intitulé, une image est nommée par les personnes identifiées
  et sa date.

## Recherches d'une fiche

Chaque fiche a une partie « Recherches », entre les notes et la galerie, et le sommaire en haut de la
fiche y mène, avec le nombre de recherches encore à faire. Une ligne en bas de la liste en ajoute une :
le texte, une catégorie facultative (naissance, mariage, décès, recensement, militaire, autre) et un
lieu ou un service d'archives facultatif ; Entrée l'ajoute et laisse le curseur dans le champ pour la
suivante. Le rond à gauche coche une recherche faite (elle passe en fin de liste, barrée, avec sa
date) ou la remet à faire ; « Modifier » la rouvre en place, « × » la supprime. Chaque changement est
une action de l'historique, annulable par Ctrl+Z, et s'enregistre comme le reste de la fiche
(`actions/tasks.js`, `model/tasks.js`). Le formulaire de la fiche ne les montre pas mais les garde
(`services/person-save.js`). Sans droit d'écriture, la liste se lit seulement. Format :
[Recherche](../data-format.md#recherche-task).
