/**
 * "Back to the top": a round arrow at the bottom right of a list scrolled down more than a screen
 * (register, analysis, sources, gallery…); a click brings that list back to its top.
 */
import { t } from '../i18n.js';

const MIN_SCROLL = 600; // pixels scrolled before the arrow shows
const MIN_HEIGHT = 240; // smaller boxes (fields, menus) scroll without it
const INSET = 20;       // from the list's bottom right corner

let list = null; // the list the arrow brings back up

function button() {
  let el = document.getElementById('toTop');
  if (!el) {
    el = document.createElement('button');
    el.id = 'toTop';
    el.type = 'button';
    el.className = 'to-top';
    el.dataset.act = 'to-top';
    el.innerHTML = '<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path d="M8 13V3.5M3.5 8 8 3.5 12.5 8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    document.body.appendChild(el);
  }
  el.setAttribute('aria-label', t('toTop'));
  el.title = t('toTop');
  return el;
}

/** Where the arrow goes: the bottom right corner of the list, inside the window. */
export function toTopPlace(rect, size, view) {
  return {
    left: Math.round(Math.min(rect.right, view.w) - size - INSET),
    top: Math.round(Math.min(rect.bottom, view.h) - size - INSET),
  };
}

export function hideToTop() {
  list = null;
  const el = document.getElementById('toTop');
  if (el) el.classList.remove('on');
}

/** Scroll anywhere: a long list scrolled down shows the arrow at its corner, back at its top hides it. */
export function onScrollToTop(target) {
  const el = target && target.nodeType === 1 ? target : document.scrollingElement;
  if (!el || el.clientHeight < MIN_HEIGHT) return;
  if (el.scrollTop < MIN_SCROLL) {
    if (el === list) hideToTop();
    return;
  }
  list = el;
  const arrow = button();
  const rect = el === document.scrollingElement ? { right: innerWidth, bottom: innerHeight } : el.getBoundingClientRect();
  const at = toTopPlace(rect, 44, { w: innerWidth, h: innerHeight });
  arrow.style.left = at.left + 'px';
  arrow.style.top = at.top + 'px';
  arrow.classList.add('on');
}

/** The arrow's click: the list back at its top, gently unless the system asks for less motion. */
export function scrollListTop() {
  const el = list;
  hideToTop();
  if (!el) return;
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
}
