# Site familial

[← Documentation technique](../DEVELOPMENT.md)

Une copie de l'arbre à envoyer à sa famille, que les proches consultent sans pouvoir la modifier :
un seul fichier HTML, qui s'ouvre d'un double-clic sur un téléphone comme sur un ordinateur, sans
Internet ni serveur. Il s'envoie par e-mail, se copie sur une clé USB ou se dépose sur n'importe quel
hébergement. C'est l'utilisateur qui choisit à qui il l'envoie.

## Utilisation

Exporter → « Site familial » :

- **Photos** : portraits, et images de la galerie où ne figurent que des personnes montrées. Elles
  alourdissent le fichier : la taille estimée s'affiche sous les options.
- **Notes** : notes des fiches, des événements et légendes des images.
- **Sources** : l'intitulé et la nature de chaque acte, sans son image, sa cote, sa note ni le texte lu.
- **Montrer aussi les personnes vivantes** : décochée par défaut ; cochée, un avertissement rappelle
  de demander leur accord.

« Créer le site familial » télécharge `lignee-<arbre>-site-familial.html` (`family-site` en anglais).
Le site est dans la langue de l'interface au moment de l'export.

## Ce que montre le site

- **Accueil** : titre de l'arbre, date de l'export, nombre de personnes (et de vivants masqués),
  d'unions, de noms de famille, années couvertes, une personne par laquelle commencer et les noms de
  famille.
- **Recherche** par prénom, nom, lieu, profession ou année, sans tenir compte des accents.
- **Fiche** : nom (et nom de jeune fille), naissance, décès, âge au décès, profession, parents,
  unions avec leurs enfants, enfants dont l'autre parent n'est pas connu, frères et sœurs,
  événements, notes, sources et photos. Chaque nom mène à sa fiche.
- **Ancêtres** : un schéma sur quatre générations, puis chaque génération avec les numéros Sosa.
- **Descendants** : les familles imbriquées, puis le nombre de personnes de chaque génération.
- **Noms de famille** : chaque nom et les personnes qui le portent.

Clair ou sombre selon le réglage de l'appareil ; mise en page adaptée au téléphone ; s'imprime
sans l'en-tête.

## Personnes vivantes

Une personne est **présumée vivante** sauf si :

- son décès est connu (date, lieu, case « Décédé(e) »), ou elle a une inhumation ou une crémation ;
- ou elle est née il y a **100 ans ou plus**. Sans date de naissance, l'année est estimée d'après
  un baptême, sinon d'après sa première union ou son aîné, 15 ans avant. Sans aucune date, elle est
  présumée vivante.

Par défaut, une personne présumée vivante n'apparaît que par ses liens : « Personne vivante », sans
nom, sexe, date, lieu, profession, note, source ni photo. Ses unions perdent date et lieu ; une image
de la galerie où elle est identifiée n'est pas reprise. On peut tout de même passer par sa fiche pour
aller de ses parents à ses enfants. Le compte des personnes masquées s'affiche sous les options.

Le filtre « Vivants » de l'arbre (`isDead`) compte comme vivante toute personne sans décès connu,
même née en 1850 ; le site familial, lui, ne masque pas cette personne (`presumedLiving`).

Les notes d'une personne décédée peuvent nommer des vivants : à relire avant d'envoyer, ou décocher
« Notes ».

## Fonctionnement

| Fichier | Rôle |
| --- | --- |
| `js/model/family-site.js` | Règle des vivants, données réduites selon les options (`buildSiteData`) |
| `js/services/family-site.js` | Photos intégrées, fichier HTML, politique de sécurité, taille estimée |
| `js/site/viewer.js` | La visionneuse, sans import : pages, recherche, ancêtres, descendants |
| `js/site/viewer.css` | Son style, aux couleurs de Lignée |
| `js/ui/transfer.js` | Options et bouton de la fenêtre Exporter |

1. `buildSiteData(options)` lit l'arbre ouvert et produit des données prêtes à afficher : noms,
   dates au format long, lieux, professions traduites, libellés des événements et des unions dans la
   langue choisie (fonctions de `model/people.js`, `model/occupations.js`, `utils/dates.js`). Les
   identifiants sont remplacés par `p1`, `p2`… ; les textes de la visionneuse (`site.*` de
   `i18n/fr.js` et `i18n/en.js`) l'accompagnent.
2. `embedPhotos` remplace les photos enregistrées en fichiers (serveur local) par des data URL ; une
   photo introuvable est retirée.
3. `loadViewer` lit `js/site/viewer.js` et `viewer.css` à côté des scripts de l'application
   (`import.meta.url`) : le même code marche avec le serveur local et sur GitHub Pages.
4. `buildSiteHtml` assemble la page : les données dans `<script type="application/json">`
   (`<`, `>` et `&` échappés en `<`…), la visionneuse dans `<script type="module">`, le
   style dans `<style>`, et une politique de sécurité qui n'autorise que ce script et ce style (par
   leur empreinte SHA-256) et les images intégrées.

Les données du site (`v: 1`) :

| Champ | Contenu |
| --- | --- |
| `title`, `date`, `lang`, `intro` | Titre de l'arbre, date de l'export, langue, lignes de l'accueil |
| `texts` | Textes de la visionneuse |
| `root` | Personne par laquelle commencer : la personne centrale, ou son plus proche ancêtre montré |
| `people` | `{ id, g, s, m, x, y, b: { d, p }, d: { d, p }, dead, age, o, ev, n, src, ph, f, mo }` ; une personne masquée : `{ id, h: 1, f, mo }` |
| `unions` | `{ a, b, t, d, p, e }` ; avec une personne masquée : `{ a, b }` |
| `media` | `{ src, who, t, d, n }` |

La taille estimée additionne la visionneuse, les données et les photos : la longueur d'une data URL,
ou, pour un fichier du serveur local, 40 Ko pour un portrait et 400 Ko pour une image de la galerie.

## Limites

- Le fichier n'est pas chiffré : quiconque le reçoit peut le lire et le transférer.
- Les photos des sources (actes) ne sont pas reprises.
- Le site reflète l'arbre au moment de l'export : il faut le recréer pour le mettre à jour.
- Un arbre de plusieurs milliers de personnes avec photos peut peser plusieurs dizaines de Mo, trop
  pour un e-mail : décocher « Photos » ou passer par une clé USB ou un hébergement.
