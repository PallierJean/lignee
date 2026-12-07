/** The themes of the Analysis tab, each a space of the navigation: [space, label key, views [view, label key]]. */
export const AN_GROUPS = [
  ['check', 'an.gCheck', [['kin', 'an.kin'], ['checks', 'an.checks'], ['dups', 'an.dups'], ['stats', 'an.stats']]],
  ['docs', 'an.gDocs', [['acts', 'an.acts'], ['tasks', 'an.tasks'], ['insee', 'an.insee'], ['sources', 'an.sources'], ['archives', 'an.archives']]],
  ['time', 'an.gTime', [['cal', 'an.cal'], ['time', 'an.time'], ['places', 'an.places'], ['map', 'an.map']]],
  ['images', 'an.gImages', [['gallery', 'an.gallery']]],
];

/** Spaces of the themes: 'check', 'docs', 'time', 'images'. */
export const AN_SPACES = AN_GROUPS.map(([space]) => space);

/** Theme of Analysis view `view` ('kin' → 'check'); 'check' for an unknown one. */
export const groupOf = (view) => (AN_GROUPS.find(([, , views]) => views.some(([v]) => v === view)) || AN_GROUPS[0])[0];

/** The view a theme opens on first: the certificates have their own space, the documents start on the research. */
export const firstView = (space) => (space === 'docs' ? 'tasks' : AN_GROUPS.find(([s]) => s === space)[2][0][0]);
