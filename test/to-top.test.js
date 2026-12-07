import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toTopPlace } from '../js/ui/to-top.js';

test('remonter en haut : la flèche au coin bas droit de la liste, dans la fenêtre', () => {
  assert.deepEqual(toTopPlace({ right: 1200, bottom: 700 }, 44, { w: 1600, h: 900 }), { left: 1136, top: 636 });
  assert.deepEqual(toTopPlace({ right: 1800, bottom: 1500 }, 44, { w: 1600, h: 900 }), { left: 1536, top: 836 }, 'liste plus grande que la fenêtre');
});
