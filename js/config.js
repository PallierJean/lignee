/**
 * Application constants: tree dimensions, zoom, date formats,
 * browser storage keys.
 */

// Tree dimensions, in pixels (CARD_W, CARD_H and PHOTO_D must match .card in tree.css)
export const CARD_W = 152;  // card width: portrait card, photo above the name
export const CARD_H = 128;  // card height
export const PRINT_W = 176; // printed card: name and dates side by side, no photo
export const PRINT_H = 88;
export const PHOTO_D = 84;  // diameter of a card in photo mode (photo only, name on hover)
// Size of the cards being laid out: CARD_W × CARD_H, or PHOTO_D × PHOTO_D in photo mode
export let CW = CARD_W;
export let CH = CARD_H;

/** Lays the tree out with photo cards (true) or full cards (false). */
export function setCardSize(photos) {
  CW = photos ? PHOTO_D : CARD_W;
  CH = photos ? PHOTO_D : CARD_H;
}

/** Runs `fn` with printed cards, whatever the screen shows, then puts the size back. */
export function withPrintCards(fn) {
  const [w, h] = [CW, CH];
  CW = PRINT_W;
  CH = PRINT_H;
  try {
    return fn();
  } finally {
    CW = w;
    CH = h;
  }
}
export const HG = 18;   // horizontal gap between two neighbouring cards
export const VG = 58;   // vertical gap between two generations
export const SG = 32;   // gap between two spouses
export const PAD = 48;  // margin around the tree

// Available zoom levels
export const ZOOMS = [0.35, 0.45, 0.55, 0.7, 0.85, 1, 1.15, 1.3, 1.6, 2, 2.5, 3]; // 35 %: the whole of a big tree at a glance

// Colour themes (css/tokens.css); "auto" follows the system, "season" changes with the date
export const THEMES = ['auto', 'season', 'light', 'dark', 'noel', 'halloween', 'printemps', 'ete', 'automne', 'maraudeur', 'constellations', 'porcelaine', 'matrix', 'grandline', 'galaxie', 'daltonisme', 'contraste', 'contraste-sombre'];
// Tree filters (S.filter): the other cards are faded
export const TREE_FILTERS = ['living', 'acts', 'acts-birth', 'acts-marriage', 'acts-death', 'acts-missing'];

// Interface text size (data-text attribute on <html>, css/base.css); the tree has its own zoom
export const TEXT_SIZES = ['normal', 'large', 'xlarge'];

// GEDCOM months (import/export); displayed months are in i18n.js
export const GM = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

// Browser local storage keys
export const PREF_KEY = 'lignee.view.v1';   // display preferences
export const TREES_KEY = 'lignee.trees.v1'; // list of trees in local mode
export const TREE_KEY = 'lignee.tree.';     // + id: data of a tree in local mode
export const LANG_KEY = 'lignee.lang.v1';   // interface language: 'fr' or 'en'
export const REPO_KEY = 'lignee.repo.v1';   // repository linked to each tree, without the token
export const GEO_KEY = 'lignee.geo.v2';     // coordinates of places already located, department checked
export const GEO_OLD_KEY = 'lignee.geo.v1'; // located before: shown until located again
export const INSEE_KEY = 'lignee.insee.v1'; // INSEE death records found for each record
export const DUP_KEY = 'lignee.dups.v1';     // "Not a duplicate" pairs, per tree
export const CHK_KEY = 'lignee.checks.v1';   // consistency warnings dismissed, per tree
export const REQ_KEY = 'lignee.requested.v1'; // death certificates already requested: { [tree]: { [record]: day } }
export const EXPORT_KEY = 'lignee.exported.v1'; // time of each tree's last export
export const ME_KEY = 'lignee.me.v1';       // the user's own record per tree (recent certificates of their line): { [tree]: id }
export const CC_KEY = 'lignee.cc.v1';       // the user's e-mail, copied on requests to town halls
export const EXPORT_STALE = 30;               // days after which the local banner reminds to export
export const BANNER_SNOOZE = 7;               // days the local banner stays closed

// Starting tree (and tree of the data created before multiple trees were supported);
// its default name is t('ts.default')
export const DEFAULT_TREE = 'principal';
export const EXAMPLE_FILE = 'data/arbres/exemple-famille-bertrand.json'; // family loaded on the first visit

/**
 * A sheet's @page rule, in millimetres: Chrome doesn't know the A2 keyword,
 * ignores the whole rule and cuts the sheet to its default size.
 */
export const pageRule = (w, h, margin) => `@page { size: ${w}mm ${h}mm; margin: ${margin}mm; }`;

// System preferences
export const reduced = window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
  : false;
export const narrow = () => (window.matchMedia ? window.matchMedia('(max-width: 900px)').matches : false);

/** Two interlaced rings (married person), in a 20 × 12 box. */
export const RINGS_PATH = 'M8.86 10.64A5 5 0 1 1 10.93 9.09M11.14 1.36A5 5 0 1 1 9.07 2.91';
