import assert from 'node:assert/strict';
import { test } from 'node:test';
import { peekPlace } from '../js/ui/peek.js';

const view = { w: 1000, h: 800 };
const tile = (left, top) => ({ left, top, right: left + 100, height: 100 });

test('aperçu : à droite de la vignette, sinon à gauche, sinon au centre ; toujours dans la fenêtre', () => {
  assert.deepEqual(peekPlace(tile(50, 300), 400, 300, view), { left: 162, top: 200 }, 'à droite, centré en hauteur');
  assert.deepEqual(peekPlace(tile(800, 300), 400, 300, view), { left: 388, top: 200 }, 'pas la place à droite : à gauche');
  assert.equal(peekPlace(tile(50, 0), 400, 300, view).top, 8, 'pas au-dessus du haut');
  assert.equal(peekPlace(tile(50, 760), 400, 300, view).top, 492, 'pas sous le bas');
  assert.equal(peekPlace(tile(450, 300), 600, 300, view).left, 200, 'ni à droite ni à gauche : au centre de la fenêtre');
});
