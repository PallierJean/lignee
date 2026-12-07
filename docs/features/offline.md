# Application installée, hors connexion

[← Documentation technique](../DEVELOPMENT.md)

Sur le site GitHub Pages (mode navigateur), Lignée est une application web installable
(Progressive Web App) : elle s'ajoute à l'écran d'accueil d'un téléphone et s'ouvre ensuite sans
réseau. Pas à pas pour les utilisateurs : [README](../../README.md#sur-votre-téléphone-même-sans-réseau).

## Les pièces

| Fichier | Rôle |
| --- | --- |
| `manifest.webmanifest` | Nom, icônes, couleurs du thème par défaut, `display: standalone` ; `start_url` et `scope` relatifs (`./`), valables sous `/lignee/` comme sur `localhost` |
| `assets/icons/` | Icônes 192 et 512 px, et une icône « maskable » (fond plein, dessin dans la zone sûre) ; PNG tirés des SVG par `scripts/make-icons.sh` (Chrome sans interface) |
| `sw.js` | Le service worker : garde les fichiers de l'application et y répond |
| `js/model/offline.js` | Règles pures : quelles requêtes passent par le cache, nom du cache |
| `scripts/precache.mjs` | Liste des fichiers gardés et version, écrites dans `_site/sw.js` par `scripts/build-site.sh` |
| `js/ui/offline.js` | Enregistre le service worker, propose la nouvelle version, suit le réseau |

## Ce qui est gardé, et ce qui ne l'est jamais

À l'installation, le service worker garde **tous** les fichiers de l'application :
`index.html`, `package.json` (la version affichée), le manifeste, `css/`, `js/` (modules, scènes
des thèmes, communes de `js/data/`), `assets/` (polices, icônes) et `images/`, environ 3 Mo.
Les licences des polices (`.txt`) et les fichiers cachés restent dehors. Il répond ensuite à ces
fichiers depuis son cache, la page comprise : la page et ses modules viennent toujours de la même
version.

Il ne touche **jamais** (`requestPolicy` dans `js/model/offline.js`) :

- les routes du serveur local (`api/…`) ;
- `data/` : les arbres et leurs photos, toujours lus frais (le serveur vérifie leur version par
  `ETag` / `If-Match` : une copie ancienne provoquerait des conflits), et la famille d'exemple ;
- les autres sites : GitHub, OpenStreetMap, l'annuaire de service-public.fr, jsDelivr et Hugging
  Face (modèles de la voix, que leurs bibliothèques gardent elles-mêmes) ;
- les requêtes autres que `GET`, les adresses avec paramètres, les fichiers absents de la liste.

Ces requêtes vont au réseau comme sans service worker. Un fichier gardé disparu du cache (place
libérée par le navigateur) est redemandé au réseau.

`test/offline.test.js` vérifie que chaque fichier que la page charge (balises de `index.html`,
`url()` des CSS, `import` statiques et dynamiques, images citées par le JS, icônes du manifeste)
est dans la liste : un nouveau module hors des dossiers gardés fait échouer les tests.

## Serveur local : pas de service worker

Avec `npm start`, `js/ui/offline.js` n'enregistre rien et retire un service worker laissé par
une visite passée à la même adresse, avec les caches de Lignée. Raisons :

- les arbres et photos y passent par `api/trees` et doivent toujours venir du disque ;
- les fichiers de l'application changent à chaque `git pull` ou modification : un cache
  demanderait de recharger deux fois, et le serveur ne sert de toute façon que cet ordinateur,
  qui n'a pas besoin de réseau pour le joindre.

Le serveur sert quand même `sw.js`, non construit (`VERSION = 'dev'`) : un tel service worker ne
répond à rien et efface les caches de Lignée. Un navigateur qui en gardait un plus ancien à cette
adresse le remplace donc par celui-ci à sa prochaine vérification.

Le choix se fait après l'ouverture de l'arbre, quand `S.mode` est connu : `local` (pas de
serveur) enregistre le service worker, `file` le retire.

## Versions et mises à jour

`scripts/build-site.sh` lance `node scripts/precache.mjs _site`, qui écrit dans `_site/sw.js` :

- `FILES` : la liste des fichiers gardés ;
- `VERSION` : la version de `package.json` suivie d'une empreinte SHA-256 de tous ces fichiers
  (`4.15.1-2d95a8239a56`).

Le cache s'appelle `lignee-<VERSION>`. Une nouvelle version publiée par semantic-release change
`package.json`, donc `sw.js` ; un changement de fichier sans nouvelle version (correction de la
documentation publiée, mise à jour d'un outil) change l'empreinte. Dans les deux cas, le
navigateur voit un `sw.js` différent à sa prochaine visite et installe le nouveau service worker,
qui télécharge tous les fichiers (`cache: 'reload'`, sans le cache HTTP de GitHub Pages) dans un
nouveau cache.

Le nouveau service worker attend : la page ouverte affiche « Une nouvelle version de Lignée est
prête » avec un bouton « Recharger » (`toastAction` de `ui/toast.js`, `data-act="app-reload"`).
Le clic lui demande de prendre la main (`skip-waiting`), puis la page se recharge
(`controllerchange`) ; les caches des versions précédentes sont alors supprimés. Une version
déjà en attente à l'ouverture est proposée de la même façon. La première installation affiche
« Lignée est prête à fonctionner sans connexion sur cet appareil ».

Pourquoi le cache d'abord, page comprise, plutôt que le réseau d'abord pour le HTML : une page
neuve avec des modules anciens (ou l'inverse) casserait l'application ; avec une seule version
par cache, tout change ensemble, au moment choisi par l'utilisateur. La vérification de la
nouvelle version, elle, passe toujours par le réseau : le navigateur relit `sw.js` à chaque
ouverture, sans son cache HTTP.

Le service worker est un module (`type: 'module'`), comme le reste de l'application : Chrome,
Edge et Safari le prennent. Un navigateur qui ne le prend pas, ou une page servie ni en `https`
ni sur `localhost`, garde Lignée en ligne, sans changement.

## Sans réseau

`isOffline()` (`utils/helpers.js`) lit `navigator.onLine` ; seul « hors ligne » est sûr. Les
fonctions qui ont besoin d'Internet le disent au lieu d'échouer sans explication :

| Fonction | Sans réseau |
| --- | --- |
| Sauvegarde GitHub | Rien n'est envoyé ; le bandeau dit que les modifications restent dans l'arbre, un message s'affiche une fois ; au retour du réseau (événement `online`), l'envoi repart seul (`networkChanged` de `ui/repo-link.js`) |
| Localiser les lieux, trouver une mairie, vérifier à l'INSEE | Message « Pas de connexion à Internet » au lieu de l'erreur générique |
| Voix dans le navigateur | Le message dit que les modèles demandent le réseau |

## Vérifier à la main

```bash
sh scripts/build-site.sh
cd _site && python3 -m http.server 8080
```

Ouvrez <http://localhost:8080/>, puis les outils de développement de Chrome : onglet
**Application** > **Manifest** (aucune erreur) et **Service workers** (activé). Cochez
**Offline** et rechargez : Lignée s'ouvre. Pour simuler une nouvelle version, modifiez un fichier
du projet, relancez `sh scripts/build-site.sh` et rechargez la page : le message « Recharger »
apparaît.
