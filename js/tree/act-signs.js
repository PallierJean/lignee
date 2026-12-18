/**
 * The genealogists' signs of a record's certificates, shown on the tree's cards and the fan's
 * sectors while the "Acts" filter is on: ° birth or baptism, × marriage, † death or burial; lit
 * when the picture of the certificate is in a source, dim when it is missing, left out when there is
 * none to have (never married, still alive).
 */
import { S } from '../state.js';
import { esc } from '../utils/dom.js';
import { t } from '../i18n.js';
import { personActs } from '../model/civil-acts.js';

const SIGNS = [['birth', '°'], ['marriage', '×'], ['death', '†']];

/** Whether the tree shows the signs: the "Acts" filter or one of its choices is on. */
export const actsShown = () => S.filter === 'acts' || String(S.filter || '').startsWith('acts-');

/** [{ kind, sign, has }] of record `id`: the certificates it could have. */
export const actSigns = (id) => {
  const acts = personActs(id);
  return SIGNS.filter(([kind]) => acts[kind] !== null).map(([kind, sign]) => ({ kind, sign, has: acts[kind] }));
};

/** What the signs say, for a tooltip or a screen reader: "Birth certificate: in hand · Death certificate: missing". */
export const actSignsText = (signs) => signs.map((x) => t(x.has ? 'acts.signHas' : 'acts.signMissing', t('src.' + x.kind))).join(' · ');

/** The signs of record `id` on a card, as HTML. */
export function cardSigns(id) {
  const signs = actSigns(id);
  return `<span class="acts-signs" title="${esc(actSignsText(signs))}">`
    + signs.map((x) => `<b class="as ${x.has ? 'on' : 'off'}">${x.sign}</b>`).join('') + '</span>';
}

/** The signs of record `id` in a fan sector, as the tspans of one line. */
export const fanSigns = (id) => actSigns(id).map((x) => `<tspan class="as ${x.has ? 'on' : 'off'}">${x.sign}</tspan>`).join(' ');
