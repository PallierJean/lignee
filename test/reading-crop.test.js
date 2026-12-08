import assert from 'node:assert/strict';
import { test, describe } from 'node:test';
import { cropLines } from '../js/model/sources.js';

describe('recadrer un acte dans la lecture', () => {
  test('les cadres des lignes suivent le recadrage ; coupés au bord ; une ligne hors du cadre disparaît', () => {
    const rect = { x: 0.1, y: 0.2, w: 0.5, h: 0.5 };
    const lines = [
      { box: [0.2, 0.3, 0.2, 0.05], text: 'dedans', conf: 0.9, ok: true },
      { box: [0, 0.6, 0.3, 0.2], text: 'à cheval', conf: 0.8 },
      { box: [0.7, 0.1, 0.2, 0.05], text: 'dehors', conf: 0.9 },
    ];
    assert.deepEqual(cropLines(lines, rect), [
      { box: [0.2, 0.2, 0.4, 0.1], text: 'dedans', conf: 0.9, ok: true },
      { box: [0, 0.8, 0.4, 0.2], text: 'à cheval', conf: 0.8 },
    ]);
    assert.deepEqual(cropLines(lines, { x: 0, y: 0, w: 1, h: 1 }).map((l) => l.box), lines.map((l) => l.box));
    assert.deepEqual(cropLines(null, rect), []);
  });

  test('le bouton Recadrer, seulement quand on peut modifier', async () => {
    const { S } = await import('../js/state.js');
    const { loadTree, person, resetApp } = await import('./helpers.js');
    const { openReading, closeReading } = await import('../js/ui/reading.js');
    resetApp();
    loadTree([person('a', { given: 'Anne', sources: [{ kind: 'birth', title: 'Naissance', photo: 'data:image/png;base64,A' }] })]);
    const sid = [...S.sources.keys()][0];
    openReading(sid);
    assert.match(document.getElementById('readCard').innerHTML, /data-act="read-crop">Recadrer/);
    closeReading();
    S.canWrite = false;
    openReading(sid);
    assert.doesNotMatch(document.getElementById('readCard').innerHTML, /read-crop/);
    closeReading();
    S.canWrite = true;
  });
});
