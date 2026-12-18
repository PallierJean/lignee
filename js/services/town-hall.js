/**
 * Contact details of a French town hall, or of a department's archives, from the official directory
 * of service-public.fr (open data). Asked only when the user clicks: only the commune's name and
 * department are sent.
 * Results are kept in memory until the page is reloaded.
 */
const API = 'https://api-lannuaire.service-public.fr/api/explore/v2.1/catalog/datasets/api-lannuaire-administration/records';

/** Search page of the directory, when the town hall isn't found automatically. */
export const townHallSearchUrl = (city) => 'https://lannuaire.service-public.fr/recherche?whoWhat=Mairie&where=' + encodeURIComponent(city);

/** Search page of the directory for a department's archives (`name`: the department's name). */
export const archivesSearchUrl = (name) => 'https://lannuaire.service-public.fr/recherche?whoWhat=' + encodeURIComponent('Archives départementales') + '&where=' + encodeURIComponent(name);

const cache = new Map();

// Fallback when the directory's API is out of order: the commune's INSEE code, region and department
const GEO = 'https://geo.api.gouv.fr/communes';

/** A name as the directory writes it in its addresses: no accents, lowercase, words joined by "-". */
const slug = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const pages = new Map();

/**
 * Page of commune `city`'s town hall (department `dept`) on lannuaire.service-public.gouv.fr, found
 * through geo.api.gouv.fr: the site works even when its API doesn't. null if the commune isn't known.
 */
export async function townHallPage(city, dept) {
  // Paris: a town hall per arrondissement, and no page for the city itself
  if (!FRENCH_DEPT.test(dept) || dept === '75') return null;
  const k = dept + '|' + city;
  if (pages.has(k)) return pages.get(k);
  const params = new URLSearchParams({ nom: city, codeDepartement: dept, fields: 'nom,code,departement,region', limit: '5' });
  const res = await fetch(GEO + '?' + params);
  if (!res.ok) throw new Error(String(res.status));
  const list = await res.json();
  const hit = (Array.isArray(list) ? list : []).find((c) => slug(c.nom) === slug(city));
  const page = hit && hit.region && hit.departement && /^[0-9AB]{5}$/.test(hit.code)
    ? `https://lannuaire.service-public.gouv.fr/${slug(hit.region.nom)}/${slug(hit.departement.nom)}/mairie-${hit.code}-01` : null;
  pages.set(k, page);
  return page;
}

/** First value of a directory field stored as a JSON list ([{ valeur }]), or ''. */
function first(field) {
  try {
    const list = typeof field === 'string' ? JSON.parse(field) : field;
    return (Array.isArray(list) && list[0] && list[0].valeur) || '';
  } catch (e) {
    return '';
  }
}

/** Only http(s) links are kept: a directory entry can't slip in another kind of link. */
const web = (url) => (/^https?:\/\//i.test(url || '') ? url : '');

// French departments only: the directory knows nothing else
const FRENCH_DEPT = /^(\d{2}|2[AB]|97\d)$/;

/** First directory entry matching `where`, as { name, email, phone, site, form }, or null; kept under key `k`. */
async function lookUp(k, where) {
  if (cache.has(k)) return cache.get(k);
  const params = new URLSearchParams({ where, select: 'nom,adresse_courriel,telephone,site_internet,formulaire_contact', limit: '1' });
  const res = await fetch(API + '?' + params);
  if (!res.ok) throw new Error(String(res.status));
  const [hit] = (await res.json()).results || [];
  const found = hit ? {
    name: hit.nom || '',
    email: /^[^\s@<>"]+@[^\s@<>"]+$/.test(hit.adresse_courriel || '') ? hit.adresse_courriel : '',
    phone: first(hit.telephone),
    site: web(first(hit.site_internet)),
    form: web(hit.formulaire_contact),
  } : null;
  cache.set(k, found);
  return found;
}

/**
 * Town hall of commune `city` in department `dept`: { name, email, phone, site, form },
 * or null if the directory has no town hall of that name there.
 */
export async function findTownHall(city, dept) {
  if (!FRENCH_DEPT.test(dept)) return null;
  const name = String(city).replace(/["\\]/g, '');
  return lookUp(dept + '|' + city, `nom = "Mairie - ${name}" and startswith(code_insee_commune, "${dept}")`);
}

/**
 * Archives of department `dept` (Paris: the Archives de Paris), where registers older than two
 * centuries are kept: { name, email, phone, site, form }, or null if the directory doesn't have them.
 */
export async function findArchives(dept) {
  if (!FRENCH_DEPT.test(dept)) return null;
  return lookUp('archives|' + dept, `(startswith(nom, "Archives départementales") or nom = "Archives de Paris") and startswith(code_insee_commune, "${dept}")`);
}

/** Forgets the town halls already found (tests). */
export const resetTownHalls = () => { cache.clear(); pages.clear(); };
