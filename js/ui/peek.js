/**
 * Larger preview of a gallery thumbnail while the mouse rests on it: the image, up to PEEK
 * pixels and nearly the window's height, beside the thumbnail when there is room (centred in the
 * window otherwise), with its caption (the people on it).
 * Only with a mouse: on a touch screen, a tap opens the viewer as before.
 */
const PEEK = 1100;  // largest side of the preview, in pixels
const FILL = 0.88;  // at most this share of the window's width and height
const DELAY = 250;  // the mouse rests on the thumbnail this long first
const GAP = 12;     // between the thumbnail and the preview

let timer = 0;
let shown = null;   // thumbnail previewed

const canHover = () => typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;

function box() {
  let el = document.getElementById('medPeek');
  if (!el) {
    el = document.createElement('div');
    el.id = 'medPeek';
    el.className = 'med-peek';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<img alt=""><span></span>';
    document.body.appendChild(el);
  }
  return el;
}

/** Where the preview goes: right of the thumbnail, or left, or else centred in the window; always inside it. */
export function peekPlace(tile, w, h, view) {
  const left = tile.right + GAP + w <= view.w ? tile.right + GAP : tile.left - GAP - w >= 0 ? tile.left - GAP - w : Math.max(8, (view.w - w) / 2);
  const top = Math.min(Math.max(8, tile.top + tile.height / 2 - h / 2), view.h - h - 8);
  return { left: Math.round(left), top: Math.round(Math.max(8, top)) };
}

function show(tile) {
  const img = tile.querySelector('img');
  if (!img || !img.naturalWidth) return;
  // As large as PEEK and the window allow, keeping its proportions (a small image is enlarged too)
  const caption = tile.dataset.label ? 28 : 0;
  const k = Math.min(PEEK / Math.max(img.naturalWidth, img.naturalHeight),
    (innerWidth * FILL) / img.naturalWidth, (innerHeight * FILL - caption) / img.naturalHeight);
  const w = img.naturalWidth * k;
  const h = img.naturalHeight * k;
  const el = box();
  el.querySelector('img').src = img.currentSrc || img.src;
  el.querySelector('img').style.width = Math.round(w) + 'px';
  el.querySelector('span').textContent = tile.dataset.label || '';
  const at = peekPlace(tile.getBoundingClientRect(), w, h + caption, { w: innerWidth, h: innerHeight });
  el.style.left = at.left + 'px';
  el.style.top = at.top + 'px';
  el.classList.add('on');
  shown = tile;
}

export function hidePeek() {
  clearTimeout(timer);
  shown = null;
  const el = document.getElementById('medPeek');
  if (el) el.classList.remove('on');
}

/** mouseover anywhere: a gallery thumbnail starts its preview, anything else ends it. */
export function onPeekOver(target) {
  const tile = target && target.closest ? target.closest('.med[data-act="media-open"]') : null;
  if (tile === shown) return;
  hidePeek();
  if (tile && canHover()) timer = setTimeout(() => show(tile), DELAY);
}
